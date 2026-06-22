import { describe, it, expect, vi } from "vitest";

// calculateRentScore is pure, but its module imports the Prisma client (used
// only by recalculateAllRentScores). Stub the DB module so the unit test
// doesn't pull in a real client / connection.
vi.mock("./prisma", () => ({ prisma: {} }));

import { calculateRentScore, getRentScoreLabel } from "./rentScore";

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

describe("calculateRentScore", () => {
  it("returns a neutral 50 for a tenant with no history", () => {
    expect(calculateRentScore([])).toBe(50);
  });

  it("scores a perfect on-time payer near the top", () => {
    const payments = Array.from({ length: 12 }, (_, i) => ({
      dueDate: daysAgo((i + 1) * 30),
      paymentDate: daysAgo((i + 1) * 30), // paid on the due date
      paymentStatus: "Paid",
      amountDue: 100_000,
      amountPaid: 100_000,
    }));
    const score = calculateRentScore(payments);
    expect(score).toBeGreaterThanOrEqual(95);
  });

  it("penalizes a current overdue streak", () => {
    const payments = [
      { dueDate: daysAgo(90), paymentDate: daysAgo(90), paymentStatus: "Paid", amountDue: 100_000, amountPaid: 100_000 },
      { dueDate: daysAgo(60), paymentDate: null, paymentStatus: "Overdue", amountDue: 100_000, amountPaid: 0 },
      { dueDate: daysAgo(30), paymentDate: null, paymentStatus: "Overdue", amountDue: 100_000, amountPaid: 0 },
    ];
    const score = calculateRentScore(payments);
    expect(score).toBeLessThan(50);
  });

  it("clamps output into [0, 100]", () => {
    const score = calculateRentScore([
      { dueDate: daysAgo(30), paymentDate: null, paymentStatus: "Overdue", amountDue: 100_000, amountPaid: 0 },
    ]);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("labels map to the right bands", () => {
    expect(getRentScoreLabel(90).label).toBe("Excellent");
    expect(getRentScoreLabel(75).label).toBe("Good");
    expect(getRentScoreLabel(55).label).toBe("Fair");
    expect(getRentScoreLabel(20).label).toBe("Needs Improvement");
  });
});
