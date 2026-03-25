import { prisma } from "./prisma";

interface PaymentRecord {
  dueDate: Date;
  paymentDate: Date | null;
  paymentStatus: string;
  amountDue: number;
  amountPaid: number;
}

/**
 * Calculate a tenant's RentScore (0–100) based on payment history.
 *
 * Factors:
 * - On-time payment rate (50%)
 * - Payment completion rate (20%)
 * - Tenure / history length (15%)
 * - No overdue streak bonus (15%)
 */
export function calculateRentScore(payments: PaymentRecord[]): number {
  if (payments.length === 0) return 50; // New tenant, neutral score

  let onTimeCount = 0;
  let totalAmountDue = 0;
  let totalAmountPaid = 0;
  let currentOverdueStreak = 0;
  let maxOverdueStreak = 0;
  let tempStreak = 0;

  // Sort by due date ascending
  const sorted = [...payments].sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

  for (const p of sorted) {
    totalAmountDue += p.amountDue;
    totalAmountPaid += p.amountPaid;

    const isPaid = p.paymentStatus === "Paid";
    const isOnTime = isPaid && p.paymentDate && p.paymentDate <= new Date(p.dueDate.getTime() + 3 * 24 * 60 * 60 * 1000); // 3-day grace

    if (isOnTime) {
      onTimeCount++;
      tempStreak = 0;
    } else if (p.paymentStatus === "Overdue") {
      tempStreak++;
      maxOverdueStreak = Math.max(maxOverdueStreak, tempStreak);
    }
  }

  // Check if most recent payments are overdue
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].paymentStatus === "Overdue") currentOverdueStreak++;
    else break;
  }

  // Factor 1: On-time rate (0-50 points)
  const onTimeRate = onTimeCount / payments.length;
  const onTimeScore = onTimeRate * 50;

  // Factor 2: Payment completion rate (0-20 points)
  const completionRate = totalAmountDue > 0 ? Math.min(totalAmountPaid / totalAmountDue, 1) : 1;
  const completionScore = completionRate * 20;

  // Factor 3: Tenure bonus (0-15 points) — max at 12+ months of history
  const tenureMonths = Math.min(payments.length, 12);
  const tenureScore = (tenureMonths / 12) * 15;

  // Factor 4: No overdue streak bonus (0-15 points)
  const streakPenalty = Math.min(currentOverdueStreak * 5, 15);
  const streakScore = 15 - streakPenalty;

  const total = Math.round(Math.max(0, Math.min(100, onTimeScore + completionScore + tenureScore + streakScore)));
  return total;
}

/**
 * Get a label and color for a RentScore value.
 */
export function getRentScoreLabel(score: number): { label: string; color: string } {
  if (score >= 85) return { label: "Excellent", color: "emerald" };
  if (score >= 70) return { label: "Good", color: "blue" };
  if (score >= 50) return { label: "Fair", color: "amber" };
  return { label: "Needs Improvement", color: "red" };
}

/**
 * Recalculate and persist RentScore for all tenants with payment history.
 */
export async function recalculateAllRentScores(): Promise<number> {
  const tenants = await prisma.tenant.findMany({
    include: {
      leases: {
        include: { payments: true },
      },
    },
  });

  let updated = 0;

  for (const tenant of tenants) {
    const allPayments: PaymentRecord[] = tenant.leases.flatMap((l) => l.payments);

    if (allPayments.length === 0 && tenant.rentScore === null) continue;

    const score = calculateRentScore(allPayments);

    if (score !== tenant.rentScore) {
      await prisma.tenant.update({
        where: { id: tenant.id },
        data: { rentScore: score },
      });
      updated++;
    }
  }

  return updated;
}
