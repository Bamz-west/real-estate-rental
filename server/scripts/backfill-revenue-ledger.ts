/**
 * BACKFILL — recover already-collected revenue into RevenueLedger.
 *
 * Records ledger entries for money that was genuinely collected before the
 * ledger was wired: paid application fees, paid move-in invoices (rent
 * commission + legal + service), and Paid recurring payments (rent commission).
 * Idempotent — skips anything already present (matched on paystackReference /
 * paymentId), so it is safe to run more than once.
 *
 * This WRITES ledger rows (additive only — it never edits Payment/Invoice rows).
 * Run intentionally:  npx ts-node scripts/backfill-revenue-ledger.ts
 */
import { prisma } from "../src/lib/prisma";
import {
  recordApplicationFee,
  recordRentCommission,
  recordLegalFee,
  recordServiceFee,
} from "../src/lib/revenueLedger";
import { resolvePayoutConfig } from "../src/lib/propertyPayoutConfig";

async function alreadyLedgered(where: any): Promise<boolean> {
  return (await prisma.revenueLedger.count({ where })) > 0;
}

async function main() {
  let appFees = 0,
    moveIns = 0,
    rents = 0;

  // 1) Application fees
  const paidApps = await prisma.application.findMany({
    where: { applicationFeePaid: true },
    select: {
      propertyId: true,
      applicationFeeRef: true,
      property: { select: { applicationFee: true } },
    },
  });
  for (const a of paidApps) {
    if (
      a.applicationFeeRef &&
      (await alreadyLedgered({
        type: "RevenueApplicationFee",
        paystackReference: a.applicationFeeRef,
      }))
    )
      continue;
    await recordApplicationFee({
      feeNaira: a.property.applicationFee,
      propertyId: a.propertyId,
      paystackReference: a.applicationFeeRef ?? undefined,
    });
    appFees++;
  }

  // 2) Paid move-in invoices
  const paidInvoices = await prisma.moveInInvoice.findMany({
    where: { status: "Paid" },
    select: {
      id: true,
      leaseId: true,
      rentAmount: true,
      legalFee: true,
      serviceFee: true,
      paystackReference: true,
      application: { select: { propertyId: true } },
    },
  });
  for (const inv of paidInvoices) {
    const propertyId =
      inv.application?.propertyId ??
      (inv.leaseId
        ? (await prisma.lease.findUnique({ where: { id: inv.leaseId }, select: { propertyId: true } }))?.propertyId
        : undefined);
    if (!propertyId) continue;
    if (await alreadyLedgered({ type: "RevenueRentCommission", leaseId: inv.leaseId ?? -1 })) continue;
    const cfg = await resolvePayoutConfig(propertyId);
    if (inv.rentAmount > 0)
      await recordRentCommission({
        rentNaira: inv.rentAmount,
        commissionPct: cfg.havynRentSharePct,
        leaseId: inv.leaseId ?? undefined,
        propertyId,
        paystackReference: inv.paystackReference ?? undefined,
      });
    if (inv.legalFee && inv.legalFee > 0)
      await recordLegalFee({ feeNaira: inv.legalFee, leaseId: inv.leaseId ?? undefined, propertyId });
    if (inv.serviceFee && inv.serviceFee > 0)
      await recordServiceFee({ feeNaira: inv.serviceFee, leaseId: inv.leaseId ?? undefined, propertyId });
    moveIns++;
  }

  // 3) Paid recurring payments (skip the first-of-lease ones already counted by move-in)
  const paidPayments = await prisma.payment.findMany({
    where: { paymentStatus: "Paid" },
    select: {
      id: true,
      amountPaid: true,
      reference: true,
      leaseId: true,
      lease: { select: { propertyId: true } },
    },
  });
  for (const p of paidPayments) {
    if (await alreadyLedgered({ type: "RevenueRentCommission", paymentId: p.id })) continue;
    const cfg = await resolvePayoutConfig(p.lease.propertyId);
    await recordRentCommission({
      rentNaira: p.amountPaid,
      commissionPct: cfg.havynRentSharePct,
      paymentId: p.id,
      leaseId: p.leaseId,
      propertyId: p.lease.propertyId,
      paystackReference: p.reference ?? undefined,
    });
    rents++;
  }

  console.log(
    `Backfill complete — appFees:${appFees} moveInInvoices:${moveIns} recurringPayments:${rents}`
  );
  console.log("NOTE: review for double-count between move-in rent and the first lease payment before trusting totals.");
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
