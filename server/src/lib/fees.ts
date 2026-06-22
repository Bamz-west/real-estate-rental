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
// Renewals carry a reduced agency/renewal commission (no new agreement is
// drafted, so legal + application fees are waived). Industry-standard renewal
// commission in Nigeria is roughly half the first-let agency fee.
export const RENEWAL_AGENCY_FEE_PCT = 5;
// Shortlet bookings are a separate rail from long-let rent: the platform takes a
// service commission on the accommodation here (this is independent of the
// scrapped long-let rent commission). Competitive vs Airbnb's ~15% host fee.
export const BOOKING_COMMISSION_PCT = 10;
// Platform ceiling separating a shortlet (nightly booking rail) from a tenancy
// (lease rail). Stays longer than this must go through the lease flow.
export const SHORTLET_MAX_NIGHTS = 90;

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

/** Reduced renewal commission = 5% of annual rent (legal/application waived). */
export function renewalAgencyFee(property: PriceInput, units = 1): number {
  return Math.round(annualRent(property, units) * (RENEWAL_AGENCY_FEE_PCT / 100));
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

// Independent-agent listings default to the standard 10% agency rate. The agent
// can pick a lower rate (or 0 to waive), but leaving it unset must NOT silently
// mean "no agency fee" — it means the platform-standard 10%.
export const DEFAULT_AGENCY_FEE_PCT = AGENCY_FEE_CAP_PCT;

/** Effective agency percentage: unset → standard 10%; otherwise clamped [0,10]. */
export function effectiveAgencyPct(pct: number | null | undefined): number {
  if (pct == null || Number.isNaN(pct)) return DEFAULT_AGENCY_FEE_PCT;
  return clampAgencyPct(pct) ?? DEFAULT_AGENCY_FEE_PCT;
}

/**
 * Agency fee for an independent-agent listing. A null/unset percentage defaults
 * to the standard 10% of annual rent; an explicit 0 means the agent waived it.
 */
export function independentAgencyFee(
  property: PriceInput,
  pct: number | null | undefined,
  units = 1
): number | null {
  const effective = effectiveAgencyPct(pct);
  if (effective === 0) return null;
  return Math.round(annualRent(property, units) * (effective / 100));
}
