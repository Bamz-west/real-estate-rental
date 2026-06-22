import { describe, it, expect } from "vitest";
import {
  intervalMonthsForFrequency,
  periodRentForFrequency,
  buildRentSchedule,
  computeLeaseDates,
  leaseTermMonths,
  monthlyRentForProperty,
  firstPeriodRent,
} from "./rentPeriod";

describe("rentPeriod", () => {
  it("interval months per frequency", () => {
    expect(intervalMonthsForFrequency("Quarterly")).toBe(3);
    expect(intervalMonthsForFrequency("Biannually")).toBe(6);
    expect(intervalMonthsForFrequency("Annually")).toBe(12);
    expect(intervalMonthsForFrequency("Monthly")).toBe(1);
    expect(intervalMonthsForFrequency(null)).toBe(1);
    expect(intervalMonthsForFrequency(undefined)).toBe(1);
  });

  const p = { pricePerMonth: 50_000, paymentFrequency: "Monthly" as const };

  it("monthly bills one month", () => {
    expect(periodRentForFrequency(p)).toBe(50_000);
  });

  it("quarterly/biannually bill multiples of the monthly rent", () => {
    expect(periodRentForFrequency({ ...p, paymentFrequency: "Quarterly" })).toBe(150_000);
    expect(periodRentForFrequency({ ...p, paymentFrequency: "Biannually" })).toBe(300_000);
  });

  it("annually prefers pricePerAnnum, falls back to monthly*12", () => {
    expect(
      periodRentForFrequency({ pricePerMonth: 50_000, pricePerAnnum: 500_000, paymentFrequency: "Annually" })
    ).toBe(500_000);
    expect(
      periodRentForFrequency({ pricePerMonth: 50_000, paymentFrequency: "Annually" })
    ).toBe(600_000);
  });

  it("scales by units (regression: invoice vs schedule must agree)", () => {
    expect(periodRentForFrequency({ ...p, paymentFrequency: "Quarterly" }, 2)).toBe(300_000);
  });
});

describe("term-aware billing (issues 2/3/5)", () => {
  const start = new Date("2026-06-21T00:00:00.000Z");
  const months = (n: number) => {
    const d = new Date(start);
    d.setMonth(d.getMonth() + n);
    return d;
  };

  it("leaseTermMonths maps each term", () => {
    expect(leaseTermMonths("Monthly")).toBe(1);
    expect(leaseTermMonths("SixMonths")).toBe(6);
    expect(leaseTermMonths("OneYear")).toBe(12);
    expect(leaseTermMonths("TwoYears")).toBe(24);
    expect(leaseTermMonths(null)).toBe(12);
  });

  it("monthlyRentForProperty prefers annual ÷ 12 when set", () => {
    expect(monthlyRentForProperty({ pricePerMonth: 50_000 })).toBe(50_000);
    expect(monthlyRentForProperty({ pricePerMonth: 50_000, pricePerAnnum: 540_000 })).toBe(45_000);
    expect(monthlyRentForProperty({ pricePerMonth: 50_000 }, 2)).toBe(100_000);
  });

  it("computeLeaseDates adds the term to the move-in date", () => {
    const { startDate, endDate } = computeLeaseDates(start, "SixMonths");
    expect(startDate.getTime()).toBe(start.getTime());
    expect(endDate.getTime()).toBe(months(6).getTime());
  });

  // THE bug: a 6-month lease on an Annually property must NOT bill a full year.
  it("6-month lease on Annually property bills 6 months, not 12", () => {
    const prop = { pricePerMonth: 50_000, paymentFrequency: "Annually" as const };
    const sched = buildRentSchedule(prop, start, months(6), 1);
    expect(sched).toHaveLength(1);
    expect(sched[0].months).toBe(6);
    expect(sched[0].amount).toBe(300_000); // not 600_000
    expect(firstPeriodRent(prop, start, months(6), 1)).toBe(300_000);
  });

  it("12-month lease on Annually property bills one full year", () => {
    const prop = { pricePerMonth: 50_000, paymentFrequency: "Annually" as const };
    const sched = buildRentSchedule(prop, start, months(12), 1);
    expect(sched).toHaveLength(1);
    expect(sched[0].amount).toBe(600_000);
  });

  it("monthly frequency on a 6-month lease yields 6 installments", () => {
    const prop = { pricePerMonth: 50_000, paymentFrequency: "Monthly" as const };
    const sched = buildRentSchedule(prop, start, months(6), 1);
    expect(sched).toHaveLength(6);
    expect(sched.every((s) => s.amount === 50_000)).toBe(true);
  });

  it("biannual frequency on a 12-month lease yields two equal halves", () => {
    const prop = { pricePerMonth: 50_000, paymentFrequency: "Biannually" as const };
    const sched = buildRentSchedule(prop, start, months(12), 1);
    expect(sched).toHaveLength(2);
    expect(sched[0].amount).toBe(300_000);
    expect(sched[1].amount).toBe(300_000);
  });

  it("pro-rates a final partial period (7-month lease, biannual)", () => {
    const prop = { pricePerMonth: 50_000, paymentFrequency: "Biannually" as const };
    const sched = buildRentSchedule(prop, start, months(7), 1);
    expect(sched).toHaveLength(2);
    expect(sched[0].months).toBe(6);
    expect(sched[1].months).toBe(1);
    const total = sched.reduce((s, x) => s + x.amount, 0);
    expect(total).toBe(350_000); // exactly 7 months — never overbills
  });

  it("total scheduled rent always equals monthly × lease months", () => {
    const prop = { pricePerMonth: 50_000, paymentFrequency: "Quarterly" as const };
    for (const term of [1, 6, 12, 24]) {
      const sched = buildRentSchedule(prop, start, months(term), 1);
      const total = sched.reduce((s, x) => s + x.amount, 0);
      expect(total).toBe(50_000 * term);
    }
  });
});
