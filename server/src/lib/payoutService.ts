import crypto from "crypto";
import { prisma } from "./prisma";
import { initiateTransfer, verifyTransfer } from "./paystack";
import { safeRecordAudit } from "./audit";
import { resolvePayoutConfig } from "./propertyPayoutConfig";
import {
  recordRentCommission,
  recordLegalFee,
  recordServiceFee,
  recordLatePenalty,
  recordBookingCommission,
  recordAgencyFee,
} from "./revenueLedger";
import { BOOKING_COMMISSION_PCT } from "./fees";
import { isHavynAgent } from "./havynAgent";
import { getLandlordSettlementHoldUntil } from "./landlordPerks";
import { emitToAdmins } from "./socket";

const HAVYN_PLATFORM_ID = "HAVYN_PLATFORM";
const MAX_RETRY_COUNT = 3;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// Phase 4: rent split is now sourced from PropertyPayoutConfig (5/95/0 default)
// instead of the legacy PaymentSplit (3/10/87). The legacy fallback is gone —
// every property uses the locked plan defaults unless explicitly configured.

export async function createPayoutsForRentPayment(paymentId: number): Promise<void> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      lease: {
        include: {
          property: { select: { id: true, managerCognitoId: true, landlordCognitoId: true } },
        },
      },
    },
  });

  if (!payment?.lease) return;

  const existing = await prisma.payout.findFirst({ where: { paymentId } });
  if (existing) return;

  const property = payment.lease.property;
  const cfg = await resolvePayoutConfig(property.id);
  const amount = payment.amountPaid;
  const isSelfManaging = !property.landlordCognitoId || property.landlordCognitoId === property.managerCognitoId;

  const payouts: Array<{
    paymentId: number;
    recipientCognitoId: string;
    recipientType: string;
    amount: number;
    feeType: string;
    holdUntil?: Date | null;
  }> = [];

  // Havyn rent commission — 0% by default now (platform fee scrapped); only
  // created if an admin configured a per-property rent share.
  if (cfg.havynRentSharePct > 0) {
    payouts.push({
      paymentId,
      recipientCognitoId: HAVYN_PLATFORM_ID,
      recipientType: "havyn",
      amount: round2(amount * (cfg.havynRentSharePct / 100)),
      feeType: "rent",
    });
  }

  // Manager rent share (Variant 2). 0 by default — only fires if admin set it.
  if (cfg.managerRentSharePct > 0) {
    payouts.push({
      paymentId,
      recipientCognitoId: property.managerCognitoId,
      recipientType: "agent",
      amount: round2(amount * (cfg.managerRentSharePct / 100)),
      feeType: "rent",
    });
  }

  // Landlord remainder. When self-managing (no landlord row), the manager
  // receives the full landlord share — they're acting in both capacities.
  const landlordAmount = round2(amount * (cfg.landlordRentSharePct / 100));
  if (!isSelfManaging) {
    // Settlement hold: premium landlords settle faster (shorter / no hold).
    const holdUntil = await getLandlordSettlementHoldUntil(property.landlordCognitoId);
    payouts.push({
      paymentId,
      recipientCognitoId: property.landlordCognitoId!,
      recipientType: "landlord",
      amount: landlordAmount,
      feeType: "rent",
      holdUntil,
    });
  } else {
    // Roll landlord share into the manager's payout — create one if it
    // doesn't exist yet (managerRentSharePct was 0 above).
    const existingMgr = payouts.find((p) => p.recipientType === "agent");
    if (existingMgr) {
      existingMgr.amount = round2(existingMgr.amount + landlordAmount);
    } else {
      payouts.push({
        paymentId,
        recipientCognitoId: property.managerCognitoId,
        recipientType: "agent",
        amount: landlordAmount,
        feeType: "rent",
      });
    }
  }

  await prisma.payout.createMany({ data: payouts });
  console.log(
    `[PAYOUT] Created ${payouts.length} rent payouts for payment #${paymentId} (split source: ${cfg.source})`
  );

  // Crystallize Havyn's rent commission to the P&L ledger (only when non-zero).
  if (cfg.havynRentSharePct > 0) {
    await recordRentCommission({
      rentNaira: amount,
      commissionPct: cfg.havynRentSharePct,
      paymentId,
      leaseId: payment.leaseId,
      propertyId: property.id,
      paystackReference: payment.reference ?? undefined,
    });
  }
}

export async function createPayoutsForMoveInPayment(invoiceId: number): Promise<void> {
  const invoice = await prisma.moveInInvoice.findUnique({
    where: { id: invoiceId },
    include: {
      application: {
        include: {
          property: { select: { id: true, managerCognitoId: true, landlordCognitoId: true } },
        },
      },
    },
  });

  if (!invoice?.application) return;

  const existing = await prisma.payout.findFirst({ where: { moveInInvoiceId: invoiceId } });
  if (existing) return;

  const property = invoice.application.property;
  const cfg = await resolvePayoutConfig(property.id);
  const managerCognitoId = property.managerCognitoId;
  const landlordCognitoId = property.landlordCognitoId;
  const isSelfManaging = !landlordCognitoId || landlordCognitoId === managerCognitoId;

  const payouts: Array<{
    moveInInvoiceId: number;
    recipientCognitoId: string;
    recipientType: string;
    amount: number;
    feeType: string;
    holdUntil?: Date | null;
  }> = [];

  // Rent portion — uses the property's configured rent split (5/95/0 default).
  if (invoice.rentAmount > 0) {
    const rent = invoice.rentAmount;
    if (cfg.havynRentSharePct > 0) {
      payouts.push({
        moveInInvoiceId: invoiceId,
        recipientCognitoId: HAVYN_PLATFORM_ID,
        recipientType: "havyn",
        amount: round2(rent * (cfg.havynRentSharePct / 100)),
        feeType: "rent",
      });
    }
    if (cfg.managerRentSharePct > 0) {
      payouts.push({
        moveInInvoiceId: invoiceId,
        recipientCognitoId: managerCognitoId,
        recipientType: "agent",
        amount: round2(rent * (cfg.managerRentSharePct / 100)),
        feeType: "rent",
      });
    }
    const landlordRent = round2(rent * (cfg.landlordRentSharePct / 100));
    if (!isSelfManaging) {
      // Settlement hold: premium landlords settle faster (shorter / no hold).
      const holdUntil = await getLandlordSettlementHoldUntil(landlordCognitoId);
      payouts.push({
        moveInInvoiceId: invoiceId,
        recipientCognitoId: landlordCognitoId!,
        recipientType: "landlord",
        amount: landlordRent,
        feeType: "rent",
        holdUntil,
      });
    } else {
      const existingMgr = payouts.find((p) => p.recipientType === "agent" && p.feeType === "rent");
      if (existingMgr) {
        existingMgr.amount = round2(existingMgr.amount + landlordRent);
      } else {
        payouts.push({
          moveInInvoiceId: invoiceId,
          recipientCognitoId: managerCognitoId,
          recipientType: "agent",
          amount: landlordRent,
          feeType: "rent",
        });
      }
    }
  }

  // Agency (agent) fee — goes to whoever is the agent. When Havyn is the
  // managing agent (all landlord properties), it's Havyn revenue (auto-settled,
  // crystallized to the ledger). For independent-agent listings it's a real
  // payout to that agent.
  if (invoice.agencyFee && invoice.agencyFee > 0) {
    const agentRecipient = cfg.agentFeeRecipientCognitoId ?? managerCognitoId;
    if (isHavynAgent(agentRecipient)) {
      payouts.push({
        moveInInvoiceId: invoiceId,
        recipientCognitoId: HAVYN_PLATFORM_ID,
        recipientType: "havyn",
        amount: round2(invoice.agencyFee),
        feeType: "agency",
      });
    } else {
      const agentRecipientType =
        cfg.agentFeeRecipientType === "landlord" ? "landlord" : "agent";
      payouts.push({
        moveInInvoiceId: invoiceId,
        recipientCognitoId: agentRecipient,
        recipientType: agentRecipientType,
        amount: round2(invoice.agencyFee),
        feeType: "agency",
      });
    }
  }

  // Legal/agreement fee — per locked plan §2.1: 100% to Havyn.
  // Havyn supplies the lawyer + stamp; this is a pass-through service fee.
  if (invoice.legalFee && invoice.legalFee > 0) {
    payouts.push({
      moveInInvoiceId: invoiceId,
      recipientCognitoId: HAVYN_PLATFORM_ID,
      recipientType: "havyn",
      amount: round2(invoice.legalFee),
      feeType: "legal",
    });
  }

  // Service fee — held by Havyn (platform service charge). If a property has
  // a separate service-fee recipient negotiated, that's a future config knob.
  if (invoice.serviceFee && invoice.serviceFee > 0) {
    payouts.push({
      moveInInvoiceId: invoiceId,
      recipientCognitoId: HAVYN_PLATFORM_ID,
      recipientType: "havyn",
      amount: round2(invoice.serviceFee),
      feeType: "service",
    });
  }

  // Security/caution deposit — NO payouts. Stays in EscrowHold per §3.

  if (payouts.length > 0) {
    await prisma.payout.createMany({ data: payouts });
    console.log(
      `[PAYOUT] Created ${payouts.length} payouts for move-in invoice #${invoiceId} (split source: ${cfg.source})`
    );
  }

  // Crystallize Havyn's revenue from the move-in to the P&L ledger:
  // rent commission + the legal & service fees Havyn keeps in full.
  if (invoice.rentAmount > 0 && cfg.havynRentSharePct > 0) {
    await recordRentCommission({
      rentNaira: invoice.rentAmount,
      commissionPct: cfg.havynRentSharePct,
      leaseId: invoice.leaseId ?? undefined,
      propertyId: property.id,
      paystackReference: invoice.paystackReference ?? undefined,
    });
  }
  if (invoice.legalFee && invoice.legalFee > 0) {
    await recordLegalFee({
      feeNaira: invoice.legalFee,
      leaseId: invoice.leaseId ?? undefined,
      propertyId: property.id,
      paystackReference: invoice.paystackReference ?? undefined,
    });
  }
  if (invoice.serviceFee && invoice.serviceFee > 0) {
    await recordServiceFee({
      feeNaira: invoice.serviceFee,
      leaseId: invoice.leaseId ?? undefined,
      propertyId: property.id,
      paystackReference: invoice.paystackReference ?? undefined,
    });
  }
  // Agency fee is Havyn revenue only when Havyn is the managing agent.
  if (invoice.agencyFee && invoice.agencyFee > 0) {
    const agentRecipient = cfg.agentFeeRecipientCognitoId ?? managerCognitoId;
    if (isHavynAgent(agentRecipient)) {
      await recordAgencyFee({
        feeNaira: invoice.agencyFee,
        leaseId: invoice.leaseId ?? undefined,
        propertyId: property.id,
        paystackReference: invoice.paystackReference ?? undefined,
      });
    }
  }
}

// Phase 4: late-penalty payouts. When a tenant pays an overdue payment with
// a penalty surcharge, the penalty is split per the property config (default
// 60% landlord / 40% Havyn). Manager doesn't receive any of the penalty.
export async function createPayoutsForLatePenalty(args: {
  paymentId: number;
  penaltyAmount: number;
}): Promise<void> {
  if (args.penaltyAmount <= 0) return;
  const payment = await prisma.payment.findUnique({
    where: { id: args.paymentId },
    include: {
      lease: {
        include: {
          property: { select: { id: true, managerCognitoId: true, landlordCognitoId: true } },
        },
      },
    },
  });
  if (!payment?.lease) return;

  const existing = await prisma.payout.findFirst({
    where: { paymentId: args.paymentId, feeType: "late_penalty" },
  });
  if (existing) return;

  const property = payment.lease.property;
  const cfg = await resolvePayoutConfig(property.id);
  const isSelfManaging = !property.landlordCognitoId || property.landlordCognitoId === property.managerCognitoId;

  const havynShare = round2(args.penaltyAmount * (cfg.latePenaltyHavynPct / 100));
  const landlordShare = round2(args.penaltyAmount * (cfg.latePenaltyLandlordPct / 100));

  const payouts = [
    {
      paymentId: args.paymentId,
      recipientCognitoId: HAVYN_PLATFORM_ID,
      recipientType: "havyn",
      amount: havynShare,
      feeType: "late_penalty",
    },
    {
      paymentId: args.paymentId,
      recipientCognitoId: isSelfManaging ? property.managerCognitoId : property.landlordCognitoId!,
      recipientType: isSelfManaging ? "agent" : "landlord",
      amount: landlordShare,
      feeType: "late_penalty",
    },
  ];
  await prisma.payout.createMany({ data: payouts });

  // Crystallize Havyn's share of the late penalty to the P&L ledger.
  await recordLatePenalty({
    totalPenaltyNaira: args.penaltyAmount,
    havynShareNaira: havynShare,
    paymentId: args.paymentId,
    propertyId: property.id,
    paystackReference: payment.reference ?? undefined,
  });
}

// Shortlet booking payout. The host (landlord, or the manager when
// self-managing) receives the accommodation subtotal + cleaning fee, less
// Havyn's commission on the accommodation. The caution deposit is NOT paid out
// — it stays in escrow and is released after checkout. Idempotent.
export async function createPayoutsForBooking(bookingId: number): Promise<void> {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: {
      property: { select: { id: true, managerCognitoId: true, landlordCognitoId: true } },
    },
  });
  if (!booking) return;

  const existing = await prisma.payout.findFirst({ where: { bookingId } });
  if (existing) return;

  const property = booking.property;
  const cfg = await resolvePayoutConfig(property.id);
  const isSelfManaging =
    !property.landlordCognitoId || property.landlordCognitoId === property.managerCognitoId;

  const accommodation = round2(booking.nightlyRate * booking.nights * booking.unitsBooked);
  const cleaning = round2(booking.cleaningFee);
  // Havyn's commission is taken on the accommodation subtotal (not the cleaning
  // fee, which reimburses the host, nor the refundable deposit). Shortlets use a
  // dedicated booking commission, independent of the scrapped rent commission.
  const havynCommission = round2(accommodation * (BOOKING_COMMISSION_PCT / 100));
  const hostAmount = round2(accommodation + cleaning - havynCommission);

  const hostCognitoId = isSelfManaging ? property.managerCognitoId : property.landlordCognitoId!;
  const hostType = isSelfManaging ? "agent" : "landlord";

  const payouts = [
    {
      bookingId,
      recipientCognitoId: HAVYN_PLATFORM_ID,
      recipientType: "havyn",
      amount: havynCommission,
      feeType: "rent",
    },
    {
      bookingId,
      recipientCognitoId: hostCognitoId,
      recipientType: hostType,
      amount: hostAmount,
      feeType: "rent",
    },
  ];

  await prisma.payout.createMany({ data: payouts });
  console.log(`[PAYOUT] Created ${payouts.length} booking payouts for booking #${bookingId}`);

  // Crystallize Havyn's commission to the P&L ledger.
  await recordBookingCommission({
    accommodationNaira: accommodation,
    commissionPct: BOOKING_COMMISSION_PCT,
    bookingId,
    propertyId: property.id,
    paystackReference: booking.paymentReference ?? undefined,
  });
}

export async function triggerPayoutTransfer(payoutId: number): Promise<{
  success: boolean;
  reference?: string;
  error?: string;
}> {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId } });
  if (!payout) return { success: false, error: "Payout not found" };
  if (payout.status !== "Pending") return { success: false, error: "Payout is not Pending" };

  if (payout.recipientType === "havyn") {
    await prisma.payout.update({
      where: { id: payoutId },
      data: { status: "Completed", lastAttemptAt: new Date() },
    });
    emitToAdmins("payout_updated", { payoutId, status: "Completed" });
    return { success: true };
  }

  const account = await prisma.payoutAccount.findFirst({
    where: { cognitoId: payout.recipientCognitoId },
  });

  if (!account?.paystackRecipientCode) {
    // Phase 4: don't surface this as a hard Failed — the recipient just hasn't
    // added bank details yet. Mark BlockedNoAccount so the auto-unblock cron
    // picks it up the moment they do.
    await prisma.payout.update({
      where: { id: payoutId },
      data: {
        status: "BlockedNoAccount",
        failureReason: "Recipient has no Paystack transfer recipient configured",
        lastAttemptAt: new Date(),
      },
    });
    await safeRecordAudit({
      action: "payout.blocked_no_account",
      entityType: "Payout",
      entityId: payoutId,
      metadata: { recipientCognitoId: payout.recipientCognitoId },
    });
    emitToAdmins("payout_updated", { payoutId, status: "BlockedNoAccount" });
    return { success: false, error: "Recipient has no verified payout account" };
  }

  const ref = `PYT-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;

  try {
    await initiateTransfer({
      amount: Math.round(payout.amount * 100),
      recipient: account.paystackRecipientCode,
      reason: `${payout.feeType} payout`,
      reference: ref,
    });

    await prisma.payout.update({
      where: { id: payoutId },
      data: { status: "Sent", paystackTransferRef: ref, lastAttemptAt: new Date() },
    });

    emitToAdmins("payout_updated", { payoutId, status: "Sent" });
    return { success: true, reference: ref };
  } catch (err: any) {
    await prisma.payout.update({
      where: { id: payoutId },
      data: { status: "Failed", failureReason: err.message, lastAttemptAt: new Date() },
    });
    emitToAdmins("payout_updated", { payoutId, status: "Failed" });
    return { success: false, error: err.message };
  }
}

export async function retryFailedPayout(payoutId: number): Promise<{
  success: boolean;
  reference?: string;
  error?: string;
}> {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId } });
  if (!payout) return { success: false, error: "Payout not found" };
  if (payout.status !== "Failed") return { success: false, error: "Payout is not in Failed status" };
  if (payout.retryCount >= MAX_RETRY_COUNT) return { success: false, error: "Max retries exceeded" };

  await prisma.payout.update({
    where: { id: payoutId },
    data: { retryCount: payout.retryCount + 1, status: "Pending" },
  });

  return triggerPayoutTransfer(payoutId);
}

// ─── BLOCKEDNOACCOUNT AUTO-UNBLOCK ──────────────────────────
// Run from cron every 15 min. Scans BlockedNoAccount payouts; for each one
// where the recipient now has a verified PayoutAccount, transitions back to
// Pending so the next payout-cron tick can drive it through.
export async function unblockPayoutsWithAccounts(): Promise<{
  scanned: number;
  unblocked: number;
}> {
  const blocked = await prisma.payout.findMany({
    where: { status: "BlockedNoAccount" },
    take: 200,
  });
  if (blocked.length === 0) return { scanned: 0, unblocked: 0 };

  // Fetch all candidate accounts in one query — common case is a small
  // number of distinct recipients across many blocked payouts.
  const recipientIds = Array.from(new Set(blocked.map((p) => p.recipientCognitoId)));
  const accounts = await prisma.payoutAccount.findMany({
    where: {
      cognitoId: { in: recipientIds },
      paystackRecipientCode: { not: null },
    },
    select: { cognitoId: true },
  });
  const haveAccount = new Set(accounts.map((a) => a.cognitoId));

  let unblocked = 0;
  for (const payout of blocked) {
    if (!haveAccount.has(payout.recipientCognitoId)) continue;
    await prisma.payout.update({
      where: { id: payout.id },
      data: { status: "Pending", failureReason: null },
    });
    await safeRecordAudit({
      action: "payout.unblocked",
      entityType: "Payout",
      entityId: payout.id,
      metadata: { recipientCognitoId: payout.recipientCognitoId },
    });
    unblocked++;
  }
  return { scanned: blocked.length, unblocked };
}

// ─── STUCK-"SENT" RECONCILIATION ────────────────────────────
// The only path that flips Sent→Completed/Failed/Reversed is the Paystack
// `transfer.*` webhook. If that webhook is missed (misconfigured endpoint,
// downtime, dropped delivery), a payout sits in Sent forever. This job is the
// safety net: it re-queries Paystack for the true transfer status of payouts
// that have been Sent longer than `staleMinutes` and applies the same
// transitions the webhook would have. Idempotent — only touches rows still in
// Sent, so it can never race a webhook that already settled the row.
export async function reconcileSentPayouts(opts?: {
  staleMinutes?: number;
  limit?: number;
}): Promise<{ scanned: number; completed: number; failed: number; reversed: number; pending: number; errored: number }> {
  const staleMinutes = opts?.staleMinutes ?? 30;
  const limit = opts?.limit ?? 200;
  const cutoff = new Date(Date.now() - staleMinutes * 60 * 1000);

  const stuck = await prisma.payout.findMany({
    where: {
      status: "Sent",
      paystackTransferRef: { not: null },
      // Settled rows carry lastAttemptAt (set when we marked them Sent). Only
      // reconcile ones that have had time for the webhook to arrive first.
      lastAttemptAt: { lte: cutoff },
    },
    select: { id: true, paystackTransferRef: true, recipientCognitoId: true },
    take: limit,
  });
  if (stuck.length === 0) {
    return { scanned: 0, completed: 0, failed: 0, reversed: 0, pending: 0, errored: 0 };
  }

  let completed = 0, failed = 0, reversed = 0, pending = 0, errored = 0;

  for (const payout of stuck) {
    const ref = payout.paystackTransferRef!;
    let result;
    try {
      result = await verifyTransfer(ref);
    } catch (err: any) {
      errored++;
      console.error(`[RECONCILE] verifyTransfer failed for payout #${payout.id} (${ref}): ${err.message}`);
      continue;
    }

    // Map Paystack transfer status → payout status. Only act on a terminal
    // outcome; "pending"/"otp" mean it's genuinely still in flight, so leave it.
    let newStatus: "Completed" | "Failed" | "Reversed" | null = null;
    let failureReason: string | null = null;
    if (result.status === "success") newStatus = "Completed";
    else if (result.status === "failed" || result.status === "abandoned") {
      newStatus = "Failed";
      failureReason = `Transfer ${result.status} (reconciled)`;
    } else if (result.status === "reversed") {
      newStatus = "Reversed";
      failureReason = "Transfer reversed (reconciled)";
    }

    if (!newStatus) {
      pending++;
      continue;
    }

    // Guard against a webhook landing between our read and write: only flip a
    // row that is still Sent.
    const updated = await prisma.payout.updateMany({
      where: { id: payout.id, status: "Sent" },
      data: { status: newStatus, ...(failureReason ? { failureReason } : {}) },
    });
    if (updated.count === 0) {
      // A webhook beat us to it — nothing to do.
      continue;
    }

    await safeRecordAudit({
      action: `payout.reconciled_${newStatus.toLowerCase()}`,
      entityType: "Payout",
      entityId: payout.id,
      before: { status: "Sent" },
      after: { status: newStatus },
      metadata: { paystackTransferRef: ref, paystackStatus: result.status },
    });
    emitToAdmins("payout_updated", { payoutId: payout.id, status: newStatus });

    if (newStatus === "Completed") completed++;
    else if (newStatus === "Failed") failed++;
    else reversed++;
  }

  return { scanned: stuck.length, completed, failed, reversed, pending, errored };
}
