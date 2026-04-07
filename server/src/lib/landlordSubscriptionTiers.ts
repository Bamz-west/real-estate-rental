import { LandlordPlan } from "@prisma/client";

export interface LandlordTierConfig {
  listingLimit: number;
  featuredListingsPerMonth: number;
  canSelfManage: boolean;
  hasAnalytics: boolean;
  hasAdvancedAnalytics: boolean;
  hasVerifiedBadge: boolean;
  badgeType: string | null;
  hasPrioritySupport: boolean;
  hasMarketInsights: boolean;
  hasTenantVetting: boolean;
  hasMultiSplitConfig: boolean;
  hasCustomSplitPercent: boolean;
  earningsFrequency: "monthly" | "weekly";
  priceNaira: number;
  paystackPlanCode: string | null;
}

export const LANDLORD_SUBSCRIPTION_TIERS: Record<LandlordPlan, LandlordTierConfig> = {
  Basic: {
    listingLimit: 3,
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
  },
  Professional: {
    listingLimit: 15,
    featuredListingsPerMonth: 1,
    canSelfManage: true,
    hasAnalytics: true,
    hasAdvancedAnalytics: false,
    hasVerifiedBadge: true,
    badgeType: "verified",
    hasPrioritySupport: false,
    hasMarketInsights: false,
    hasTenantVetting: false,
    hasMultiSplitConfig: false,
    hasCustomSplitPercent: true,
    earningsFrequency: "weekly",
    priceNaira: 10000,
    paystackPlanCode: process.env.PAYSTACK_PLAN_LANDLORD_PRO || null,
  },
  Portfolio: {
    listingLimit: 999999,
    featuredListingsPerMonth: 5,
    canSelfManage: true,
    hasAnalytics: true,
    hasAdvancedAnalytics: true,
    hasVerifiedBadge: true,
    badgeType: "top-host",
    hasPrioritySupport: true,
    hasMarketInsights: true,
    hasTenantVetting: true,
    hasMultiSplitConfig: true,
    hasCustomSplitPercent: true,
    earningsFrequency: "weekly",
    priceNaira: 30000,
    paystackPlanCode: process.env.PAYSTACK_PLAN_LANDLORD_PORTFOLIO || null,
  },
};
