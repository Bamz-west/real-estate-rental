/**
 * PHASE 0 — FORENSIC FINANCIAL AUDIT (READ-ONLY)
 *
 * This script performs NO writes. It only reads/aggregates to quantify:
 *   A. Rent-period discrepancies (MoveInInvoice.rentAmount vs first Payment.amountDue)
 *   B. Application fees collected but never recorded in RevenueLedger
 *   C. RevenueLedger coverage by type
 *   D. The specific ngozi.obi@example.com case (issue #10)
 *   E. High-level money totals for context
 *
 * Run: npx ts-node scripts/phase0-financial-audit.ts
 */
import { prisma } from "../src/lib/prisma";

const naira = (n: number) => "NGN " + Math.round(n).toLocaleString("en-NG");
const line = () => console.log("─".repeat(72));
const koboToNaira = (k: bigint) => Number(k) / 100;

async function main() {
  console.log("\n══════════ PHASE 0 FINANCIAL AUDIT (READ-ONLY) ══════════\n");

  // ─── E. CONTEXT TOTALS ────────────────────────────────────────────────
  const [paidPayments, paidInvoices, allPayouts, propsCount, leaseCount] =
    await Promise.all([
      prisma.payment.aggregate({
        where: { paymentStatus: "Paid" },
        _sum: { amountPaid: true },
        _count: true,
      }),
      prisma.moveInInvoice.aggregate({
        where: { status: "Paid" },
        _sum: { totalAmount: true },
        _count: true,
      }),
      prisma.payout.aggregate({ _sum: { amount: true }, _count: true }),
      prisma.property.count(),
      prisma.lease.count(),
    ]);
  console.log("CONTEXT");
  line();
  console.log(`Properties: ${propsCount}   Leases: ${leaseCount}`);
  console.log(
    `Payments marked Paid: ${paidPayments._count} totalling ${naira(
      paidPayments._sum.amountPaid || 0
    )}`
  );
  console.log(
    `MoveInInvoices Paid: ${paidInvoices._count} totalling ${naira(
      paidInvoices._sum.totalAmount || 0
    )}`
  );
  console.log(
    `Payout rows: ${allPayouts._count} totalling ${naira(
      allPayouts._sum.amount || 0
    )}`
  );
  console.log("");

  // ─── A. RENT-PERIOD DISCREPANCY (issue 4 / 10) ────────────────────────
  console.log("A. RENT-PERIOD DISCREPANCY  (invoice rentAmount vs first lease Payment)");
  line();
  const paidInvoicesWithLease = await prisma.moveInInvoice.findMany({
    where: { status: "Paid", leaseId: { not: null } },
    select: {
      id: true,
      leaseId: true,
      rentAmount: true,
      totalAmount: true,
      tenantCognitoId: true,
      lease: {
        select: {
          id: true,
          property: { select: { name: true, paymentFrequency: true } },
        },
      },
    },
  });

  let mismatchCount = 0;
  let overMarkedTotal = 0; // sum of (firstPayment.amountPaid - invoice.rentAmount) where positive
  const samples: string[] = [];
  for (const inv of paidInvoicesWithLease) {
    const firstPayment = await prisma.payment.findFirst({
      where: { leaseId: inv.leaseId! },
      orderBy: { dueDate: "asc" },
      select: { id: true, amountDue: true, amountPaid: true, paymentStatus: true },
    });
    if (!firstPayment) continue;
    const delta = firstPayment.amountPaid - inv.rentAmount;
    if (Math.abs(delta) > 1) {
      mismatchCount++;
      if (delta > 0) overMarkedTotal += delta;
      if (samples.length < 12) {
        samples.push(
          `  invoice#${inv.id} lease#${inv.leaseId} freq=${inv.lease?.property
            .paymentFrequency} "${inv.lease?.property.name}" | ` +
            `invoice.rent=${naira(inv.rentAmount)} firstPayment.amountDue=${naira(
              firstPayment.amountDue
            )} amountPaid=${naira(firstPayment.amountPaid)} status=${firstPayment.paymentStatus}`
        );
      }
    }
  }
  console.log(
    `Paid invoices with a lease: ${paidInvoicesWithLease.length}`
  );
  console.log(`MISMATCHED (invoice rent != first payment paid): ${mismatchCount}`);
  console.log(
    `Total OVER-MARKED as paid beyond what was invoiced: ${naira(overMarkedTotal)}`
  );
  if (samples.length) {
    console.log("Samples:");
    samples.forEach((s) => console.log(s));
  }
  console.log("");

  // ─── B. UNRECORDED APPLICATION FEES (issue 2 / 8 / 9) ─────────────────
  console.log("B. APPLICATION FEES COLLECTED vs RECORDED IN LEDGER");
  line();
  const paidAppFees = await prisma.application.findMany({
    where: { applicationFeePaid: true },
    select: {
      id: true,
      applicationFeeRef: true,
      property: { select: { applicationFee: true } },
    },
  });
  const appFeeTotal = paidAppFees.reduce(
    (s, a) => s + (a.property.applicationFee || 0),
    0
  );
  const appFeeLedgerEntries = await prisma.revenueLedger.aggregate({
    where: { type: "RevenueApplicationFee" },
    _sum: { amountKobo: true },
    _count: true,
  });
  const ledgerAppFeeNaira = koboToNaira(
    appFeeLedgerEntries._sum.amountKobo || BigInt(0)
  );
  console.log(
    `Applications with applicationFeePaid=true: ${paidAppFees.length}`
  );
  console.log(`Sum of those property application fees: ${naira(appFeeTotal)}`);
  console.log(
    `RevenueLedger RevenueApplicationFee entries: ${appFeeLedgerEntries._count} totalling ${naira(
      ledgerAppFeeNaira
    )}`
  );
  console.log(
    `>>> UN-BOOKED application-fee revenue: ${naira(appFeeTotal - ledgerAppFeeNaira)}`
  );
  console.log(
    `>>> Payment rows for application fees: ${
      await prisma.payment.count({ where: { paymentMethod: "application_fee" } })
    } (expect 0 — app fees are not Payment rows)`
  );
  console.log("");

  // ─── C. REVENUE LEDGER COVERAGE ───────────────────────────────────────
  console.log("C. REVENUE LEDGER COVERAGE BY TYPE");
  line();
  const ledgerByType = await prisma.revenueLedger.groupBy({
    by: ["type"],
    _sum: { amountKobo: true },
    _count: true,
  });
  if (ledgerByType.length === 0) {
    console.log("  (RevenueLedger is EMPTY)");
  }
  for (const row of ledgerByType) {
    console.log(
      `  ${row.type.padEnd(26)} count=${row._count}  sum=${naira(
        koboToNaira(row._sum.amountKobo || BigInt(0))
      )}`
    );
  }
  console.log("");

  // ─── D. NGOZI CASE (issue 10) ─────────────────────────────────────────
  console.log("D. SPECIFIC CASE: ngozi.obi@example.com");
  line();
  const ngozi = await prisma.tenant.findFirst({
    where: { email: "ngozi.obi@example.com" },
    select: { cognitoId: true, name: true, email: true },
  });
  if (!ngozi) {
    console.log("  No tenant with that email found.");
  } else {
    console.log(`  Tenant: ${ngozi.name} (${ngozi.cognitoId})`);
    const invoices = await prisma.moveInInvoice.findMany({
      where: { tenantCognitoId: ngozi.cognitoId },
      select: {
        id: true, rentAmount: true, agencyFee: true, legalFee: true,
        serviceFee: true, securityDeposit: true, totalAmount: true,
        status: true, leaseId: true,
      },
    });
    console.log(`  MoveInInvoices: ${invoices.length}`);
    invoices.forEach((i) =>
      console.log(
        `    inv#${i.id} status=${i.status} lease=${i.leaseId} rent=${naira(
          i.rentAmount
        )} total=${naira(i.totalAmount)} (agency=${i.agencyFee} legal=${i.legalFee} service=${i.serviceFee} deposit=${i.securityDeposit})`
      )
    );
    const leases = await prisma.lease.findMany({
      where: { tenantCognitoId: ngozi.cognitoId },
      select: { id: true, rent: true, deposit: true, leaseStatus: true },
    });
    for (const l of leases) {
      const pays = await prisma.payment.findMany({
        where: { leaseId: l.id },
        orderBy: { dueDate: "asc" },
        select: { id: true, amountDue: true, amountPaid: true, paymentStatus: true, dueDate: true },
      });
      console.log(
        `    lease#${l.id} status=${l.leaseStatus} rent=${naira(l.rent)} payments=${pays.length}`
      );
      pays.slice(0, 6).forEach((p) =>
        console.log(
          `      pay#${p.id} due=${p.dueDate.toISOString().slice(0, 10)} amountDue=${naira(
            p.amountDue
          )} amountPaid=${naira(p.amountPaid)} ${p.paymentStatus}`
        )
      );
    }
  }
  console.log("");
  console.log("══════════ END OF READ-ONLY AUDIT ══════════\n");
}

main()
  .catch((e) => {
    console.error("AUDIT ERROR:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
