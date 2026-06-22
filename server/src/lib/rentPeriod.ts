import { PaymentFrequency, LeaseTerm } from "@prisma/client";

// ─── rentPeriod ─────────────────────────────────────────────
// Single source of truth for "what is one billing period worth".
//
// A property stores a per-month rent (`pricePerMonth`) plus a `paymentFrequency`
// describing how often the tenant is billed. Previously the move-in invoice
// billed ONE month while the generated payment schedule billed a FULL period
// (e.g. a year for Annually) and then force-marked that first payment as Paid —
// so an annual tenant was invoiced ₦50k but the books recorded ₦600k collected.
//
// Both the invoice line AND the schedule must agree on the period amount. Use
// these two functions everywhere a period rent or interval is needed.

export interface RentPeriodInput {
  pricePerMonth: number;
  pricePerAnnum?: number | null;
  paymentFrequency?: PaymentFrequency | null;
}

/** Number of months in one billing period for the given frequency. */
export function intervalMonthsForFrequency(
  freq?: PaymentFrequency | null
): number {
  switch (freq) {
    case "Quarterly":
      return 3;
    case "Biannually":
      return 6;
    case "Annually":
      return 12;
    default:
      return 1; // Monthly
  }
}

/**
 * Rent due for ONE billing period, scaled by the number of units leased.
 *
 * Monthly    → pricePerMonth × units
 * Quarterly  → pricePerMonth × 3 × units
 * Biannually → pricePerMonth × 6 × units
 * Annually   → pricePerAnnum × units  (falls back to pricePerMonth × 12 × units
 *              when no explicit annual price is set)
 */
export function periodRentForFrequency(
  property: RentPeriodInput,
  units = 1
): number {
  const u = units || 1;
  const monthly = property.pricePerMonth * u;
  switch (property.paymentFrequency) {
    case "Quarterly":
      return monthly * 3;
    case "Biannually":
      return monthly * 6;
    case "Annually":
      return property.pricePerAnnum != null
        ? property.pricePerAnnum * u
        : monthly * 12;
    default:
      return monthly; // Monthly
  }
}

// ─── TERM-AWARE BILLING ─────────────────────────────────────
// A lease's billing must never bill *beyond* the agreed term. Previously the
// schedule billed full `paymentFrequency` periods regardless of duration — so a
// 6-month lease on an "Annually" property was charged a FULL YEAR (one 12-month
// installment) for a half-year occupancy. The functions below cap each
// installment to the months actually remaining and pro-rate the final one, so
// total billed rent always equals (monthly rent × lease months).
//
// Fees (agency, legal) intentionally stay on the FULL annual rent value — see
// lib/fees.ts — independent of how long the lease runs.

/** Whole months in a lease term (used to derive endDate from a tenant's choice). */
export function leaseTermMonths(term?: LeaseTerm | string | null): number {
  switch (term) {
    case "Monthly":
      return 1;
    case "SixMonths":
      return 6;
    case "TwoYears":
      return 24;
    default:
      return 12; // OneYear / unset
  }
}

/**
 * True per-month rent for a property, scaled by units. Prefers the explicit
 * annual price (÷12) when set, else the monthly price. This is what `lease.rent`
 * stores — an honest monthly figure regardless of billing frequency.
 */
export function monthlyRentForProperty(
  property: RentPeriodInput,
  units = 1
): number {
  const u = units || 1;
  const monthly =
    property.pricePerAnnum != null
      ? property.pricePerAnnum / 12
      : property.pricePerMonth;
  return monthly * u;
}

/** Derive lease start/end from an optional move-in date and a lease term. */
export function computeLeaseDates(
  moveInDate: Date | string | null | undefined,
  term?: LeaseTerm | string | null
): { startDate: Date; endDate: Date } {
  const startDate = moveInDate ? new Date(moveInDate) : new Date();
  const endDate = new Date(startDate);
  endDate.setMonth(endDate.getMonth() + leaseTermMonths(term));
  return { startDate, endDate };
}

/** Whole calendar months from `start` up to (not past) `end`, floored at 0. */
function wholeMonthsBetween(start: Date, end: Date): number {
  let m =
    (end.getFullYear() - start.getFullYear()) * 12 +
    (end.getMonth() - start.getMonth());
  if (end.getDate() < start.getDate()) m -= 1; // ignore a partial trailing month
  return Math.max(0, m);
}

export interface ScheduledRentPeriod {
  dueDate: Date;
  months: number;
  amount: number;
}

/**
 * Build the rent installment schedule for a lease. Installments are
 * `paymentFrequency`-sized but never extend past `endDate`: the final
 * installment is pro-rated to the months actually remaining.
 *
 *   Annually freq + 6-month lease  → one ₦(6×monthly) installment
 *   Biannually   + 12-month lease  → two ₦(6×monthly) installments
 *   Monthly      + 6-month lease   → six monthly installments
 *
 * The move-in invoice's rent line is exactly `schedule[0].amount`, so the
 * invoice and the ledger can never disagree again.
 */
export function buildRentSchedule(
  property: RentPeriodInput,
  startDate: Date,
  endDate: Date,
  units = 1
): ScheduledRentPeriod[] {
  const interval = intervalMonthsForFrequency(property.paymentFrequency);
  const perMonth = monthlyRentForProperty(property, units);
  const out: ScheduledRentPeriod[] = [];
  const cursor = new Date(startDate);
  let guard = 0;
  while (cursor < endDate && guard++ < 600) {
    const remaining = wholeMonthsBetween(cursor, endDate);
    if (remaining <= 0) break;
    const months = Math.min(interval, remaining);
    out.push({
      dueDate: new Date(cursor),
      months,
      amount: Math.round(perMonth * months),
    });
    cursor.setMonth(cursor.getMonth() + months);
  }
  return out;
}

/** Rent due for the first billing period of a lease (the move-in invoice line). */
export function firstPeriodRent(
  property: RentPeriodInput,
  startDate: Date,
  endDate: Date,
  units = 1
): number {
  return buildRentSchedule(property, startDate, endDate, units)[0]?.amount ?? 0;
}
