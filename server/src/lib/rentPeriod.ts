import { PaymentFrequency } from "@prisma/client";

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
