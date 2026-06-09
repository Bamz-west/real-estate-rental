import { LedgerEntryType } from "@prisma/client";
import { prisma } from "./prisma";

// ─── revenueLedger ──────────────────────────────────────────
// Single source of truth for P&L. Every revenue/cost crystallizes here at the
// moment it's earned/incurred. Dashboard reads from this — never from raw
// Payment aggregates — so reported numbers don't shift when source records edit.
//
// All amounts in kobo (₦/100), signed: revenue +, cost -.

const NAIRA_TO_KOBO = 100;

export function nairaToKobo(naira: number): bigint {
  return BigInt(Math.round(naira * NAIRA_TO_KOBO));
}

export function koboToNaira(kobo: bigint): number {
  return Number(kobo) / NAIRA_TO_KOBO;
}

export interface RecordRevenueParams {
  type: LedgerEntryType;
  amountKobo: bigint;       // signed: revenue + / cost -
  paymentId?: number;
  payoutId?: number;
  refundId?: number;
  bookingId?: number;
  leaseId?: number;
  propertyId?: number;
  counterpartyType?: "landlord" | "manager" | "tenant" | "paystack" | "lawyer" | "havyn";
  counterpartyId?: string;
  paystackReference?: string;
  settled?: boolean;
  metadata?: unknown;
}

export async function recordRevenue(params: RecordRevenueParams) {
  return prisma.revenueLedger.create({
    data: {
      type: params.type,
      amountKobo: params.amountKobo,
      paymentId: params.paymentId,
      payoutId: params.payoutId,
      refundId: params.refundId,
      bookingId: params.bookingId,
      leaseId: params.leaseId,
      propertyId: params.propertyId,
      counterpartyType: params.counterpartyType,
      counterpartyId: params.counterpartyId,
      paystackReference: params.paystackReference,
      settled: params.settled ?? false,
      metadata: (params.metadata as object | null | undefined) ?? undefined,
    },
  });
}

export async function safeRecordRevenue(params: RecordRevenueParams) {
  try {
    await recordRevenue(params);
  } catch (err) {
    console.error("[REVENUE-LEDGER] Failed to record entry:", err);
  }
}

// ─── HIGH-LEVEL HELPERS ─────────────────────────────────────
// Convenience wrappers for the common revenue/cost cases. Use these in payment
// webhook + payout cron + refund handlers so the call sites stay readable.

export async function recordRentCommission(args: {
  rentNaira: number;
  commissionPct: number;   // Havyn's cut, e.g. 5 means 5%
  paymentId?: number;      // recurring rent has a Payment; move-in bills via invoice
  leaseId?: number;
  propertyId: number;
  paystackReference?: string;
}) {
  const commissionNaira = (args.rentNaira * args.commissionPct) / 100;
  return safeRecordRevenue({
    type: "RevenueRentCommission",
    amountKobo: nairaToKobo(commissionNaira),
    paymentId: args.paymentId,
    leaseId: args.leaseId,
    propertyId: args.propertyId,
    counterpartyType: "havyn",
    paystackReference: args.paystackReference,
    metadata: { commissionPct: args.commissionPct, rentNaira: args.rentNaira },
  });
}

export async function recordApplicationFee(args: {
  feeNaira: number;
  paymentId?: number;
  propertyId?: number;
  paystackReference?: string;
}) {
  return safeRecordRevenue({
    type: "RevenueApplicationFee",
    amountKobo: nairaToKobo(args.feeNaira),
    paymentId: args.paymentId,
    propertyId: args.propertyId,
    counterpartyType: "havyn",
    paystackReference: args.paystackReference,
  });
}

export async function recordLegalFee(args: {
  feeNaira: number;
  paymentId?: number;
  leaseId?: number;
  propertyId?: number;
  paystackReference?: string;
}) {
  return safeRecordRevenue({
    type: "RevenueLegalFee",
    amountKobo: nairaToKobo(args.feeNaira),
    paymentId: args.paymentId,
    leaseId: args.leaseId,
    propertyId: args.propertyId,
    counterpartyType: "havyn",
    paystackReference: args.paystackReference,
  });
}

export async function recordBookingCommission(args: {
  accommodationNaira: number;
  commissionPct: number; // Havyn's cut of the accommodation subtotal
  bookingId: number;
  propertyId: number;
  paystackReference?: string;
}) {
  const commissionNaira = (args.accommodationNaira * args.commissionPct) / 100;
  return safeRecordRevenue({
    type: "RevenueBookingCommission",
    amountKobo: nairaToKobo(commissionNaira),
    bookingId: args.bookingId,
    propertyId: args.propertyId,
    counterpartyType: "havyn",
    paystackReference: args.paystackReference,
    metadata: { commissionPct: args.commissionPct, accommodationNaira: args.accommodationNaira },
  });
}

export async function recordSubscriptionRevenue(args: {
  amountNaira: number;
  counterpartyType: "manager" | "landlord";
  counterpartyId: string;
  plan: string;
  paystackReference?: string;
}) {
  if (args.amountNaira <= 0) return;
  // Idempotent: don't double-book if both the redirect-verify and the webhook
  // process the same charge.
  if (args.paystackReference) {
    const existing = await prisma.revenueLedger.findFirst({
      where: { type: "RevenueSubscription", paystackReference: args.paystackReference },
    });
    if (existing) return;
  }
  return safeRecordRevenue({
    type: "RevenueSubscription",
    amountKobo: nairaToKobo(args.amountNaira),
    counterpartyType: args.counterpartyType,
    counterpartyId: args.counterpartyId,
    paystackReference: args.paystackReference,
    metadata: { plan: args.plan },
  });
}

export async function recordAgencyFee(args: {
  feeNaira: number;
  paymentId?: number;
  leaseId?: number;
  propertyId?: number;
  paystackReference?: string;
}) {
  return safeRecordRevenue({
    type: "RevenueAgencyFee",
    amountKobo: nairaToKobo(args.feeNaira),
    paymentId: args.paymentId,
    leaseId: args.leaseId,
    propertyId: args.propertyId,
    counterpartyType: "havyn",
    paystackReference: args.paystackReference,
  });
}

export async function recordServiceFee(args: {
  feeNaira: number;
  paymentId?: number;
  leaseId?: number;
  propertyId?: number;
  paystackReference?: string;
}) {
  return safeRecordRevenue({
    type: "RevenueServiceFee",
    amountKobo: nairaToKobo(args.feeNaira),
    paymentId: args.paymentId,
    leaseId: args.leaseId,
    propertyId: args.propertyId,
    counterpartyType: "havyn",
    paystackReference: args.paystackReference,
  });
}

export async function recordLatePenalty(args: {
  totalPenaltyNaira: number;
  havynShareNaira: number;   // typically 40% of penalty per business rules
  paymentId: number;
  propertyId: number;
  paystackReference?: string;
}) {
  return safeRecordRevenue({
    type: "RevenueLatePenalty",
    amountKobo: nairaToKobo(args.havynShareNaira),
    paymentId: args.paymentId,
    propertyId: args.propertyId,
    counterpartyType: "havyn",
    paystackReference: args.paystackReference,
    metadata: {
      totalPenaltyNaira: args.totalPenaltyNaira,
      havynShareNaira: args.havynShareNaira,
    },
  });
}

export async function recordPaystackProcessingCost(args: {
  costNaira: number;
  paymentId?: number;
  paystackReference?: string;
}) {
  return safeRecordRevenue({
    type: "CostPaystackProcessing",
    amountKobo: -nairaToKobo(args.costNaira),
    paymentId: args.paymentId,
    counterpartyType: "paystack",
    paystackReference: args.paystackReference,
  });
}

export async function recordPaystackTransferCost(args: {
  costNaira: number;
  payoutId?: number;
  paystackReference?: string;
}) {
  return safeRecordRevenue({
    type: "CostPaystackTransfer",
    amountKobo: -nairaToKobo(args.costNaira),
    payoutId: args.payoutId,
    counterpartyType: "paystack",
    paystackReference: args.paystackReference,
  });
}

export async function recordRefundAdjustment(args: {
  refundNaira: number;
  refundId: number;
  paymentId?: number;
  propertyId?: number;
  paystackReference?: string;
}) {
  // Refund is a negative revenue adjustment — Havyn's previously-recognized
  // commission flips back. Tracked separately from the original revenue line.
  return safeRecordRevenue({
    type: "AdjustmentRefund",
    amountKobo: -nairaToKobo(args.refundNaira),
    refundId: args.refundId,
    paymentId: args.paymentId,
    propertyId: args.propertyId,
    counterpartyType: "tenant",
    paystackReference: args.paystackReference,
  });
}
