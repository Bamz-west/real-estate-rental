// ─── fees ───────────────────────────────────────────────────
// Platform-controlled, uniform fee rules. These replace agent-set, per-listing
// fees so pricing is consistent and capped (aligned with Lagos tenancy-law
// direction: agency/legal capped, no arbitrary inspection/application fees).
//
//   Verification fee : flat ₦10,000, platform-wide, NON-REFUNDABLE (funds KYC).
//   Legal fee        : 10% of annual rent, 100% to platform (we provide the
//                      agreement + lawyer endorsement).
//   Agency fee       : capped at 10% of annual rent.
//
// The platform's separate rent commission has been scrapped — see
// propertyPayoutConfig DEFAULTS (havyn 0% / landlord 100%).

export const VERIFICATION_FEE_NAIRA = 10_000;
export const LEGAL_FEE_PCT = 10;
export const AGENCY_FEE_CAP_PCT = 10;
// Shortlet bookings are a separate rail from long-let rent: the platform takes a
// service commission on the accommodation here (this is independent of the
// scrapped long-let rent commission). Competitive vs Airbnb's ~15% host fee.
export const BOOKING_COMMISSION_PCT = 10;

interface PriceInput {
  pricePerMonth: number;
  pricePerAnnum?: number | null;
}

/** Annual rent for a property, scaled by units. */
export function annualRent(property: PriceInput, units = 1): number {
  const u = units || 1;
  const yearly =
    property.pricePerAnnum != null ? property.pricePerAnnum : property.pricePerMonth * 12;
  return yearly * u;
}

/** Legal fee = 10% of annual rent (100% platform revenue). */
export function legalFeeForProperty(property: PriceInput, units = 1): number {
  return Math.round(annualRent(property, units) * (LEGAL_FEE_PCT / 100));
}

/** Hard cap for the agency fee = 10% of annual rent. */
export function agencyFeeCap(property: PriceInput, units = 1): number {
  return Math.round(annualRent(property, units) * (AGENCY_FEE_CAP_PCT / 100));
}

/**
 * Agency fee charged on a Havyn-managed property = 10% of annual rent, minus the
 * landlord's subscription discount (premium owners pay less). This is Havyn's
 * revenue as the managing agent.
 */
export function havynAgencyFee(property: PriceInput, discountPct = 0, units = 1): number {
  const rate = Math.max(0, AGENCY_FEE_CAP_PCT - discountPct);
  return Math.round(annualRent(property, units) * (rate / 100));
}

/** Clamp an agent-supplied agency fee to the cap (null/0 stays as-is). */
export function clampAgencyFee(
  agencyFee: number | null | undefined,
  property: PriceInput,
  units = 1
): number | null {
  if (agencyFee == null) return null;
  return Math.min(agencyFee, agencyFeeCap(property, units));
}

/** Clamp an agent-supplied agency percentage into the legal range [0, 10]. */
export function clampAgencyPct(pct: number | null | undefined): number | null {
  if (pct == null || Number.isNaN(pct)) return null;
  return Math.min(Math.max(pct, 0), AGENCY_FEE_CAP_PCT);
}

/** Naira agency fee from a stored percentage of annual rent, scaled by units. */
export function agencyFeeFromPct(
  property: PriceInput,
  pct: number | null | undefined,
  units = 1
): number | null {
  const clamped = clampAgencyPct(pct);
  if (clamped == null || clamped === 0) return null;
  return Math.round(annualRent(property, units) * (clamped / 100));
}
