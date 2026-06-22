/**
 * auditMisbilledLeases — READ-ONLY money-safety audit.
 *
 * Finds leases whose recorded payment schedule disagrees with the term-capped
 * billing rule (issues 3 & 5): a lease's total scheduled rent must equal the
 * monthly rent × the number of months in the lease term. The legacy bug billed
 * a full `paymentFrequency` period regardless of term, so e.g. a 6-month lease
 * on an "Annually" property was charged a full year.
 *
 * This script MUTATES NOTHING. Money already collected (Paid payments, released
 * escrow) must be reviewed and refunded by a human — never auto-reversed.
 *
 *   Run:  npx tsx src/scripts/auditMisbilledLeases.ts
 */
import { prisma } from "../lib/prisma";
import { buildRentSchedule } from "../lib/rentPeriod";

const naira = (n: number) => `₦${Math.round(n).toLocaleString()}`;

async function main() {
  const leases = await prisma.lease.findMany({
    include: {
      property: {
        select: {
          id: true,
          name: true,
          pricePerMonth: true,
          pricePerAnnum: true,
          paymentFrequency: true,
        },
      },
      payments: { select: { amountDue: true, amountPaid: true, paymentStatus: true } },
    },
    orderBy: { id: "asc" },
  });

  let flagged = 0;
  let overcollected = 0;

  for (const lease of leases) {
    const expected = buildRentSchedule(
      lease.property,
      lease.startDate,
      lease.endDate,
      lease.unitsLeased
    );
    const expectedTotal = expected.reduce((s, p) => s + p.amount, 0);
    const scheduledTotal = lease.payments.reduce((s, p) => s + p.amountDue, 0);
    const paidTotal = lease.payments
      .filter((p) => p.paymentStatus === "Paid")
      .reduce((s, p) => s + p.amountPaid, 0);

    // A diff > ₦1 (rounding tolerance) means the schedule was built under the bug.
    if (Math.abs(scheduledTotal - expectedTotal) > 1) {
      flagged++;
      const overpaid = Math.max(0, paidTotal - expectedTotal);
      if (overpaid > 0) overcollected += overpaid;
      const termMonths =
        (lease.endDate.getFullYear() - lease.startDate.getFullYear()) * 12 +
        (lease.endDate.getMonth() - lease.startDate.getMonth());
      console.log(
        [
          `Lease #${lease.id} — ${lease.property.name} (#${lease.property.id})`,
          `  term: ${termMonths}mo  freq: ${lease.property.paymentFrequency}  units: ${lease.unitsLeased}  status: ${lease.leaseStatus}`,
          `  scheduled total: ${naira(scheduledTotal)}   term-correct: ${naira(expectedTotal)}`,
          `  already PAID:    ${naira(paidTotal)}` +
            (overpaid > 0 ? `   ⚠️  OVER-COLLECTED ${naira(overpaid)} (review/refund)` : ""),
        ].join("\n")
      );
    }
  }

  console.log("\n────────────────────────────────────────");
  console.log(`Leases scanned:        ${leases.length}`);
  console.log(`Mis-billed schedules:  ${flagged}`);
  console.log(`Total over-collected:  ${naira(overcollected)} (manual refund review required)`);
  console.log("No data was modified.");
}

main()
  .catch((e) => {
    console.error("audit failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
