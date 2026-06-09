import { LandlordPlan } from "@prisma/client";

// ─── Landlord subscription tiers ────────────────────────────
// REPOSITIONED: landlords no longer manage their own properties (Havyn is the
// agent), so these tiers no longer sell management tools. Listing is FREE and
// UNLIMITED for everyone. The agency fee is a flat 10% on every tier (the
// discount mechanic was removed). The paid tiers sell premium OWNER outcomes:
//   • faster payouts
//   • rent-guarantee eligibility (insurance-backed product, phased)
//   • portfolio analytics, tax statements, priority support, account manager
// NOTE: agencyFeeDiscountPct is retained as a field but is 0 on every tier.
// Legacy fields are retained (set to neutral values) so existing references
// keep compiling; `canSelfManage`/`hasCustomSplitPercent` are deprecated.

export interface LandlordTierConfig {
  // Legacy / retained
  listingLimit: number; // unlimited for all now
  featuredListingsPerMonth: number;
  canSelfManage: boolean; // deprecated — Havyn manages everything
  hasAnalytics: boolean;
  hasAdvancedAnalytics: boolean;
  hasVerifiedBadge: boolean;
  badgeType: string | null;
  hasPrioritySupport: boolean;
  hasMarketInsights: boolean;
  hasTenantVetting: boolean;
  hasMultiSplitConfig: boolean;
  hasCustomSplitPercent: boolean; // deprecated — fees are fixed/platform-set
  earningsFrequency: "monthly" | "weekly";
  priceNaira: number;
  paystackPlanCode: string | null;
  // Repositioned premium-owner perks
  agencyFeeDiscountPct: number; // reduces Havyn's 10% agency fee (e.g. 2 → 8%)
  payoutSpeed: "monthly" | "weekly" | "instant";
  settlementHoldDays: number; // days Havyn holds rent before releasing to the landlord (premium = shorter)
  rentGuaranteeEligible: boolean; // insurance-backed product (phased)
  hasTaxStatements: boolean;
  dedicatedAccountManager: boolean;
}

const UNLIMITED = 999999;

export const LANDLORD_SUBSCRIPTION_TIERS: Record<LandlordPlan, LandlordTierConfig> = {
  // Free — list unlimited, standard terms.
  Basic: {
    listingLimit: UNLIMITED,
    featuredListingsPerMonth: 0,
    canSelfManage: false,
    hasAnalytics: false,
    hasAdvancedAnalytics: false,
    hasVerifiedBadge: false,
    badgeType: null,
    hasPrioritySupport: false,
    hasMarketInsights: false,
    hasTenantVetting: false,
    hasMultiSplitConfig: false,
    hasCustomSplitPercent: false,
    earningsFrequency: "monthly",
    priceNaira: 0,
    paystackPlanCode: null,
    agencyFeeDiscountPct: 0, // pays the full 10% agency fee
    payoutSpeed: "monthly",
    settlementHoldDays: 4, // rent released 4 days after the tenant pays
    rentGuaranteeEligible: false,
    hasTaxStatements: false,
    dedicatedAccountManager: false,
  },
  // Premium — reduced fees, faster money, rent guarantee, analytics.
  Professional: {
    listingLimit: UNLIMITED,
    featuredListingsPerMonth: 1,
    canSelfManage: false,
    hasAnalytics: true,
    hasAdvancedAnalytics: false,
    hasVerifiedBadge: true,
    badgeType: "verified",
    hasPrioritySupport: true,
    hasMarketInsights: false,
    hasTenantVetting: true,
    hasMultiSplitConfig: false,
    hasCustomSplitPercent: false,
    earningsFrequency: "weekly",
    priceNaira: 10000,
    paystackPlanCode: process.env.PAYSTACK_PLAN_LANDLORD_PRO || null,
    agencyFeeDiscountPct: 0, // flat 10% agency fee for all tiers (discount removed)
    payoutSpeed: "weekly",
    settlementHoldDays: 2, // rent released 2 days after the tenant pays
    rentGuaranteeEligible: true,
    hasTaxStatements: true,
    dedicatedAccountManager: false,
  },
  // Portfolio — best terms for high-volume owners.
  Portfolio: {
    listingLimit: UNLIMITED,
    featuredListingsPerMonth: 5,
    canSelfManage: false,
    hasAnalytics: true,
    hasAdvancedAnalytics: true,
    hasVerifiedBadge: true,
    badgeType: "top-host",
    hasPrioritySupport: true,
    hasMarketInsights: true,
    hasTenantVetting: true,
    hasMultiSplitConfig: false,
    hasCustomSplitPercent: false,
    earningsFrequency: "weekly",
    priceNaira: 30000,
    paystackPlanCode: process.env.PAYSTACK_PLAN_LANDLORD_PORTFOLIO || null,
    agencyFeeDiscountPct: 0, // flat 10% agency fee for all tiers (discount removed)
    payoutSpeed: "instant",
    settlementHoldDays: 0, // instant settlement — released as soon as the tenant pays
    rentGuaranteeEligible: true,
    hasTaxStatements: true,
    dedicatedAccountManager: true,
  },
};
