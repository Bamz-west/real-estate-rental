import { prisma } from "./prisma";
import { createSplitGroup, updateSplitGroup } from "./paystack";
import { recordAudit, safeRecordAudit } from "./audit";

// ─── PROPERTY PAYOUT CONFIG ─────────────────────────────────
// Resolves the per-property split for rent / late penalty / agent fee, with
// fallback chain:
//   1. PropertyPayoutConfig row (Phase 4 source of truth)
//   2. Locked plan defaults (5% Havyn / 95% landlord, 0% manager)
//
// We *deliberately* do NOT fall back to the legacy PaymentSplit model. That
// model used 3/10/87 — the wrong numbers per the locked plan in
// FINANCIAL_AND_ADMIN_BUILD_PLAN.md §1. Properties without a PropertyPayoutConfig
// row use the new defaults (5/95/0) instead. This lets us migrate forward
// without touching every old property.

export interface ResolvedPayoutConfig {
  havynRentSharePct: number;
  landlordRentSharePct: number;
  managerRentSharePct: number;
  paystackSplitCode: string | null;
  agentFeeRecipientCognitoId: string | null;
  agentFeeRecipientType: "manager" | "landlord" | null;
  latePenaltyHavynPct: number;
  latePenaltyLandlordPct: number;
  source: "config" | "default";
}

// The separate platform commission on rent has been scrapped — Havyn now earns
// on the agency + legal + verification fees (acting as agent), not a cut of
// rent. Landlords receive 100% of rent by default.
const DEFAULTS = {
  havynRentSharePct: 0.0,
  landlordRentSharePct: 100.0,
  managerRentSharePct: 0.0,
  latePenaltyHavynPct: 40.0,
  latePenaltyLandlordPct: 60.0,
};

export async function resolvePayoutConfig(propertyId: number): Promise<ResolvedPayoutConfig> {
  const cfg = await prisma.propertyPayoutConfig.findUnique({
    where: { propertyId },
  });

  if (!cfg) {
    return {
      ...DEFAULTS,
      paystackSplitCode: null,
      agentFeeRecipientCognitoId: null,
      agentFeeRecipientType: null,
      source: "default",
    };
  }

  return {
    havynRentSharePct: cfg.havynRentSharePct,
    landlordRentSharePct: cfg.landlordRentSharePct,
    managerRentSharePct: cfg.managerRentSharePct,
    paystackSplitCode: cfg.paystackSplitCode,
    agentFeeRecipientCognitoId: cfg.agentFeeRecipientCognitoId,
    agentFeeRecipientType:
      cfg.agentFeeRecipientType === "manager" || cfg.agentFeeRecipientType === "landlord"
        ? cfg.agentFeeRecipientType
        : null,
    latePenaltyHavynPct: cfg.latePenaltyHavynPct,
    latePenaltyLandlordPct: cfg.latePenaltyLandlordPct,
    source: "config",
  };
}

// ─── CONFIG MUTATIONS ───────────────────────────────────────
// Admin-side endpoints call these. Validation is duplicated in the controller
// layer, but we re-validate here so direct callers (e.g. the property setup
// wizard) can't bypass the rules.

export interface UpsertPayoutConfigInput {
  propertyId: number;
  havynRentSharePct?: number;
  landlordRentSharePct?: number;
  managerRentSharePct?: number;
  agentFeeRecipientCognitoId?: string | null;
  agentFeeRecipientType?: "manager" | "landlord" | null;
  latePenaltyHavynPct?: number;
  latePenaltyLandlordPct?: number;
  updatedByAdminId?: number | null;
}

export async function upsertPayoutConfig(input: UpsertPayoutConfigInput) {
  const havyn = input.havynRentSharePct ?? DEFAULTS.havynRentSharePct;
  const landlord = input.landlordRentSharePct ?? DEFAULTS.landlordRentSharePct;
  const manager = input.managerRentSharePct ?? DEFAULTS.managerRentSharePct;

  const sum = round2(havyn + landlord + manager);
  if (sum !== 100) {
    throw new Error(
      `Rent split must sum to 100. Got ${sum} (havyn=${havyn} + landlord=${landlord} + manager=${manager}).`
    );
  }
  if (havyn < 0 || landlord < 0 || manager < 0) {
    throw new Error("Split percentages must be non-negative");
  }
  // The platform rent commission has been scrapped (Havyn earns via agency/legal
  // /verification fees as agent). havyn defaults to 0; admins may still configure
  // a rent share per property if a commercial arrangement requires it.

  const lateHavyn = input.latePenaltyHavynPct ?? DEFAULTS.latePenaltyHavynPct;
  const lateLandlord = input.latePenaltyLandlordPct ?? DEFAULTS.latePenaltyLandlordPct;
  if (round2(lateHavyn + lateLandlord) !== 100) {
    throw new Error("Late penalty split must sum to 100");
  }

  const before = await prisma.propertyPayoutConfig.findUnique({
    where: { propertyId: input.propertyId },
  });

  const result = await prisma.propertyPayoutConfig.upsert({
    where: { propertyId: input.propertyId },
    create: {
      propertyId: input.propertyId,
      havynRentSharePct: havyn,
      landlordRentSharePct: landlord,
      managerRentSharePct: manager,
      agentFeeRecipientCognitoId: input.agentFeeRecipientCognitoId ?? null,
      agentFeeRecipientType: input.agentFeeRecipientType ?? null,
      latePenaltyHavynPct: lateHavyn,
      latePenaltyLandlordPct: lateLandlord,
      updatedByAdminId: input.updatedByAdminId ?? null,
    },
    update: {
      havynRentSharePct: havyn,
      landlordRentSharePct: landlord,
      managerRentSharePct: manager,
      agentFeeRecipientCognitoId: input.agentFeeRecipientCognitoId ?? null,
      agentFeeRecipientType: input.agentFeeRecipientType ?? null,
      latePenaltyHavynPct: lateHavyn,
      latePenaltyLandlordPct: lateLandlord,
      updatedByAdminId: input.updatedByAdminId ?? null,
    },
  });

  await safeRecordAudit({
    action: before ? "property_payout_config.updated" : "property_payout_config.created",
    entityType: "PropertyPayoutConfig",
    entityId: result.id,
    before: before ?? undefined,
    after: result,
  });

  return result;
}

// ─── PAYSTACK MULTI-SPLIT ───────────────────────────────────
// When manager > 0 (Variant 2), we pre-build a Paystack Split Group so rent
// payments can reference split_code at initialization time. Each subaccount
// gets a `share` proportional to their percentage. Havyn's cut is taken via
// the bearer fee; landlord + manager subaccounts split the remainder.
//
// IMPORTANT: this requires both landlord and manager to have a verified
// PayoutAccount with a paystackSubaccountCode. If either is missing the
// caller gets a clear error and the config is saved without paystackSplitCode
// (rent payments fall back to single-subaccount mode until we can wire it).

export async function ensureMultiSplitForProperty(propertyId: number): Promise<{
  splitCode: string | null;
  reason?: string;
}> {
  const property = await prisma.property.findUnique({
    where: { id: propertyId },
    include: { payoutConfig: true, manager: true, landlord: true },
  });
  if (!property) throw new Error("Property not found");

  const cfg = property.payoutConfig;
  if (!cfg) {
    return { splitCode: null, reason: "no PropertyPayoutConfig — using defaults" };
  }
  if (cfg.managerRentSharePct === 0) {
    // Single-subaccount mode — no split group needed.
    return { splitCode: null, reason: "manager share is 0 — single-subaccount mode" };
  }
  if (!property.landlordCognitoId) {
    return { splitCode: null, reason: "no landlord on property" };
  }

  const landlordAccount = await prisma.payoutAccount.findFirst({
    where: { cognitoId: property.landlordCognitoId, userType: "landlord" },
  });
  const managerAccount = await prisma.payoutAccount.findFirst({
    where: { cognitoId: property.managerCognitoId, userType: "manager" },
  });

  if (!landlordAccount?.paystackSubaccountCode) {
    return { splitCode: null, reason: "landlord has no Paystack subaccount" };
  }
  if (!managerAccount?.paystackSubaccountCode) {
    return { splitCode: null, reason: "manager has no Paystack subaccount" };
  }

  // Paystack `share` values are integer ratios. Multiply by 100 to keep
  // 2-decimal precision (e.g. 85.5% → 8550, 9.5% → 950).
  const landlordShare = Math.round(cfg.landlordRentSharePct * 100);
  const managerShare = Math.round(cfg.managerRentSharePct * 100);

  const subaccounts = [
    { subaccount: landlordAccount.paystackSubaccountCode, share: landlordShare },
    { subaccount: managerAccount.paystackSubaccountCode, share: managerShare },
  ];

  // Either create or update the split group. Paystack returns the code on
  // creation; on update we re-use the existing code.
  let splitCode = cfg.paystackSplitCode;
  try {
    if (splitCode) {
      await updateSplitGroup(splitCode, { subaccounts });
    } else {
      const created = await createSplitGroup({
        name: `Property #${propertyId} rent split`,
        type: "percentage",
        currency: "NGN",
        subaccounts,
        bearer_type: "subaccount",
        bearer_subaccount: landlordAccount.paystackSubaccountCode,
      });
      splitCode = created?.data?.split_code ?? null;
    }

    if (splitCode && splitCode !== cfg.paystackSplitCode) {
      await prisma.propertyPayoutConfig.update({
        where: { propertyId },
        data: { paystackSplitCode: splitCode },
      });
      await recordAudit({
        action: "property_payout_config.split_group_synced",
        entityType: "PropertyPayoutConfig",
        entityId: cfg.id,
        after: { propertyId, splitCode, subaccounts },
      });
    }
    return { splitCode };
  } catch (err) {
    console.error(
      `[propertyPayoutConfig] Failed to sync Paystack split for property #${propertyId}:`,
      err
    );
    return { splitCode: null, reason: `paystack error: ${(err as Error).message}` };
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
