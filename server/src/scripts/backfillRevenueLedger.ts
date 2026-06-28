/**
 * Backfill RevenueLedger from historical records.
 *
 * The finance dashboards now read RevenueLedger exclusively, so revenue earned
 * before crystallization was wired (or in environments seeded from old data)
 * reads low until the ledger is populated. This recreates the SAME entries the
 * live code crystallizes — reading stored fee amounts off the records, not
 * recomputing them — and is idempotent: each entry is keyed on the source
 * record's unique reference / id, so re-running never double-books.
 *
 * Covers: move-in fees (rent commission where configured, legal, service,
 * agency when Havyn is the agent), renewal agency fees, recurring-rent
 * commission, booking commission, and application/verification fees.
 * NOT covered (recorded going forward, or not reconstructable here):
 * subscriptions and late penalties.
 *
 * Run: npx ts-node src/scripts/backfillRevenueLedger.ts
 */
import { LedgerEntryType, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { resolvePayoutConfig } from "../lib/propertyPayoutConfig";
import { isHavynAgent } from "../lib/havynAgent";
import { BOOKING_COMMISSION_PCT, VERIFICATION_FEE_NAIRA } from "../lib/fees";
import {
  recordRentCommission,
  recordLegalFee,
  recordServiceFee,
  recordAgencyFee,
  recordApplicationFee,
  recordBookingCommission,
} from "../lib/revenueLedger";

const counts: Record<string, number> = {
  rentCommission: 0,
  legalFee: 0,
  serviceFee: 0,
  agencyFee: 0,
  renewalAgencyFee: 0,
  bookingCommission: 0,
  applicationFee: 0,
  skippedNoRef: 0,
};

async function exists(type: LedgerEntryType, where: Prisma.RevenueLedgerWhereInput): Promise<boolean> {
  const row = await prisma.revenueLedger.findFirst({ where: { type, ...where } });
  return !!row;
}

// ── Move-in invoices (first-lets): rent commission + legal + service + agency.
async function backfillMoveInInvoices() {
  const invoices = await prisma.moveInInvoice.findMany({
    where: { status: "Paid", applicationId: { not: null } },
    include: {
      application: { include: { property: { select: { id: true, managerCognitoId: true, landlordCognitoId: true } } } },
    },
  });

  for (const inv of invoices) {
    const prop = inv.application?.property;
    if (!prop) continue;
    if (!inv.paystackReference) { counts.skippedNoRef++; continue; }
    const refWhere = { paystackReference: inv.paystackReference };
    const cfg = await resolvePayoutConfig(prop.id);

    if (inv.rentAmount > 0 && cfg.havynRentSharePct > 0 && !(await exists("RevenueRentCommission", refWhere))) {
      await recordRentCommission({
        rentNaira: inv.rentAmount,
        commissionPct: cfg.havynRentSharePct,
        leaseId: inv.leaseId ?? undefined,
        propertyId: prop.id,
        paystackReference: inv.paystackReference,
      });
      counts.rentCommission++;
    }
    if (inv.legalFee && inv.legalFee > 0 && !(await exists("RevenueLegalFee", refWhere))) {
      await recordLegalFee({ feeNaira: inv.legalFee, leaseId: inv.leaseId ?? undefined, propertyId: prop.id, paystackReference: inv.paystackReference });
      counts.legalFee++;
    }
    if (inv.serviceFee && inv.serviceFee > 0 && !(await exists("RevenueServiceFee", refWhere))) {
      await recordServiceFee({ feeNaira: inv.serviceFee, leaseId: inv.leaseId ?? undefined, propertyId: prop.id, paystackReference: inv.paystackReference });
      counts.serviceFee++;
    }
    if (inv.agencyFee && inv.agencyFee > 0) {
      const agentRecipient = cfg.agentFeeRecipientCognitoId ?? prop.managerCognitoId;
      if (isHavynAgent(agentRecipient) && !(await exists("RevenueAgencyFee", refWhere))) {
        await recordAgencyFee({ feeNaira: inv.agencyFee, leaseId: inv.leaseId ?? undefined, propertyId: prop.id, paystackReference: inv.paystackReference });
        counts.agencyFee++;
      }
    }
  }
}

// ── Renewal invoices: reduced agency fee is always Havyn revenue (matches
// handleRenewalInvoicePaid), plus rent commission where configured.
async function backfillRenewalInvoices() {
  const invoices = await prisma.moveInInvoice.findMany({
    where: { status: "Paid", applicationId: null, leaseId: { not: null } },
    include: { lease: { select: { propertyId: true } } },
  });

  for (const inv of invoices) {
    if (!inv.lease || !inv.paystackReference) { if (!inv.paystackReference) counts.skippedNoRef++; continue; }
    const propertyId = inv.lease.propertyId;
    const refWhere = { paystackReference: inv.paystackReference };
    const cfg = await resolvePayoutConfig(propertyId);

    if (inv.rentAmount > 0 && cfg.havynRentSharePct > 0 && !(await exists("RevenueRentCommission", refWhere))) {
      await recordRentCommission({
        rentNaira: inv.rentAmount,
        commissionPct: cfg.havynRentSharePct,
        leaseId: inv.leaseId ?? undefined,
        propertyId,
        paystackReference: inv.paystackReference,
      });
      counts.rentCommission++;
    }
    if (inv.agencyFee && inv.agencyFee > 0 && !(await exists("RevenueAgencyFee", refWhere))) {
      await recordAgencyFee({ feeNaira: inv.agencyFee, leaseId: inv.leaseId ?? undefined, propertyId, paystackReference: inv.paystackReference });
      counts.renewalAgencyFee++;
    }
  }
}

// ── Recurring rent payments (paid via Paystack — they carry a reference; the
// move-in first period is marked paid without one, so it's excluded here and
// covered by the move-in pass). Rent commission only when configured (> 0).
async function backfillRecurringRent() {
  const payments = await prisma.payment.findMany({
    where: { paymentStatus: "Paid", reference: { not: null } },
    include: { lease: { select: { id: true, propertyId: true } } },
  });

  for (const p of payments) {
    if (!p.lease) continue;
    const cfg = await resolvePayoutConfig(p.lease.propertyId);
    if (cfg.havynRentSharePct <= 0) continue;
    if (await exists("RevenueRentCommission", { paymentId: p.id })) continue;
    await recordRentCommission({
      rentNaira: p.amountPaid,
      commissionPct: cfg.havynRentSharePct,
      paymentId: p.id,
      leaseId: p.lease.id,
      propertyId: p.lease.propertyId,
      paystackReference: p.reference ?? undefined,
    });
    counts.rentCommission++;
  }
}

// ── Bookings (shortlets) that were paid: Havyn booking commission.
async function backfillBookings() {
  const bookings = await prisma.booking.findMany({
    where: { paidAt: { not: null } },
    select: { id: true, propertyId: true, nightlyRate: true, nights: true, unitsBooked: true, paymentReference: true },
  });

  for (const b of bookings) {
    if (await exists("RevenueBookingCommission", { bookingId: b.id })) continue;
    const accommodation = Math.round(b.nightlyRate * b.nights * b.unitsBooked * 100) / 100;
    await recordBookingCommission({
      accommodationNaira: accommodation,
      commissionPct: BOOKING_COMMISSION_PCT,
      bookingId: b.id,
      propertyId: b.propertyId,
      paystackReference: b.paymentReference ?? undefined,
    });
    counts.bookingCommission++;
  }
}

// ── Application / verification fees (flat, 100% Havyn).
async function backfillApplicationFees() {
  const apps = await prisma.application.findMany({
    where: { applicationFeePaid: true, applicationFeeRef: { not: null } },
    select: { id: true, propertyId: true, applicationFeeRef: true },
  });

  for (const a of apps) {
    if (await exists("RevenueApplicationFee", { paystackReference: a.applicationFeeRef! })) continue;
    await recordApplicationFee({
      feeNaira: VERIFICATION_FEE_NAIRA,
      propertyId: a.propertyId,
      paystackReference: a.applicationFeeRef!,
    });
    counts.applicationFee++;
  }
}

async function main() {
  console.log("[backfillRevenueLedger] starting…");
  await backfillMoveInInvoices();
  await backfillRenewalInvoices();
  await backfillRecurringRent();
  await backfillBookings();
  await backfillApplicationFees();
  console.log("[backfillRevenueLedger] done. Entries created:", counts);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("[backfillRevenueLedger] error:", e);
    process.exit(1);
  });
