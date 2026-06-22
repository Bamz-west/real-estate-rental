import { describe, it, expect } from "vitest";
import {
  annualRent,
  legalFeeForProperty,
  agencyFeeCap,
  havynAgencyFee,
  clampAgencyFee,
  clampAgencyPct,
  agencyFeeFromPct,
  effectiveAgencyPct,
  independentAgencyFee,
  renewalAgencyFee,
  LEGAL_FEE_PCT,
  AGENCY_FEE_CAP_PCT,
  RENEWAL_AGENCY_FEE_PCT,
  DEFAULT_AGENCY_FEE_PCT,
} from "./fees";

describe("fees", () => {
  const monthly = { pricePerMonth: 100_000 }; // ₦1.2M / yr
  const withAnnual = { pricePerMonth: 100_000, pricePerAnnum: 1_000_000 };

  it("annualRent uses pricePerAnnum when present, else monthly*12", () => {
    expect(annualRent(monthly)).toBe(1_200_000);
    expect(annualRent(withAnnual)).toBe(1_000_000);
  });

  it("annualRent scales by units", () => {
    expect(annualRent(monthly, 3)).toBe(3_600_000);
    expect(annualRent(monthly, 0)).toBe(1_200_000); // 0 treated as 1
  });

  it("legal fee is 10% of annual rent", () => {
    expect(legalFeeForProperty(monthly)).toBe(1_200_000 * (LEGAL_FEE_PCT / 100));
  });

  it("agency fee cap is 10% of annual rent", () => {
    expect(agencyFeeCap(monthly)).toBe(1_200_000 * (AGENCY_FEE_CAP_PCT / 100));
  });

  it("havynAgencyFee applies landlord discount and never goes negative", () => {
    expect(havynAgencyFee(monthly, 0)).toBe(120_000);
    expect(havynAgencyFee(monthly, 4)).toBe(72_000); // 6%
    expect(havynAgencyFee(monthly, 50)).toBe(0); // clamped at 0%
  });

  it("clampAgencyFee caps an agent-supplied fee, preserves null", () => {
    expect(clampAgencyFee(null, monthly)).toBeNull();
    expect(clampAgencyFee(50_000, monthly)).toBe(50_000);
    expect(clampAgencyFee(999_999, monthly)).toBe(120_000); // capped
  });

  it("clampAgencyPct clamps into [0, 10]", () => {
    expect(clampAgencyPct(null)).toBeNull();
    expect(clampAgencyPct(NaN)).toBeNull();
    expect(clampAgencyPct(-5)).toBe(0);
    expect(clampAgencyPct(25)).toBe(10);
    expect(clampAgencyPct(7)).toBe(7);
  });

  it("agencyFeeFromPct returns null for 0/null and naira otherwise", () => {
    expect(agencyFeeFromPct(monthly, null)).toBeNull();
    expect(agencyFeeFromPct(monthly, 0)).toBeNull();
    expect(agencyFeeFromPct(monthly, 5)).toBe(60_000);
    expect(agencyFeeFromPct(monthly, 50)).toBe(120_000); // clamped to 10%
  });

  it("effectiveAgencyPct defaults unset to 10%, honours explicit values incl. 0", () => {
    expect(DEFAULT_AGENCY_FEE_PCT).toBe(10);
    expect(effectiveAgencyPct(null)).toBe(10);
    expect(effectiveAgencyPct(undefined)).toBe(10);
    expect(effectiveAgencyPct(NaN)).toBe(10);
    expect(effectiveAgencyPct(0)).toBe(0); // explicitly waived
    expect(effectiveAgencyPct(5)).toBe(5);
    expect(effectiveAgencyPct(25)).toBe(10); // clamped to cap
  });

  it("independentAgencyFee defaults unset listings to 10%, 0 waives", () => {
    expect(independentAgencyFee(monthly, null)).toBe(120_000); // default 10% of ₦1.2M
    expect(independentAgencyFee(monthly, undefined)).toBe(120_000);
    expect(independentAgencyFee(monthly, 0)).toBeNull(); // agent waived
    expect(independentAgencyFee(monthly, 5)).toBe(60_000);
    expect(independentAgencyFee(monthly, null, 2)).toBe(240_000);
  });

  it("renewalAgencyFee is the reduced rate of annual rent (half the first-let cap)", () => {
    expect(RENEWAL_AGENCY_FEE_PCT).toBe(5);
    expect(renewalAgencyFee(monthly)).toBe(60_000); // 5% of ₦1.2M
    expect(renewalAgencyFee(monthly, 2)).toBe(120_000);
    // Renewal is exactly half the first-let agency cap.
    expect(renewalAgencyFee(monthly)).toBe(agencyFeeCap(monthly) / 2);
  });
});
