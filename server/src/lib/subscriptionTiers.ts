import { SubscriptionPlan } from "@prisma/client";

export interface TierConfig {
  listingLimit: number;
  featuredListingsPerMonth: number;
  hasAnalytics: boolean;
  hasVerifiedBadge: boolean;
  hasAgencyBranding: boolean;
  hasBulkUpload: boolean;
  teamMemberLimit: number;
  hasApiAccess: boolean;
  hasDedicatedSupport: boolean;
  hasPrioritySupport: boolean;
  priceNaira: number;
  paystackPlanCode: string | null;
}

export const SUBSCRIPTION_TIERS: Record<SubscriptionPlan, TierConfig> = {
  Free: {
    listingLimit: 5,
    featuredListingsPerMonth: 0,
    hasAnalytics: false,
    hasVerifiedBadge: false,
    hasAgencyBranding: false,
    hasBulkUpload: false,
    teamMemberLimit: 1,
    hasApiAccess: false,
    hasDedicatedSupport: false,
    hasPrioritySupport: false,
    priceNaira: 0,
    paystackPlanCode: null,
  },
  Pro: {
    listingLimit: 50,
    featuredListingsPerMonth: 2,
    hasAnalytics: true,
    hasVerifiedBadge: true,
    hasAgencyBranding: false,
    hasBulkUpload: false,
    teamMemberLimit: 1,
    hasApiAccess: false,
    hasDedicatedSupport: false,
    hasPrioritySupport: true,
    priceNaira: 20000,
    paystackPlanCode: process.env.PAYSTACK_PLAN_PRO || null,
  },
  Agency: {
    listingLimit: 500,
    featuredListingsPerMonth: 5,
    hasAnalytics: true,
    hasVerifiedBadge: true,
    hasAgencyBranding: true,
    hasBulkUpload: true,
    teamMemberLimit: 3,
    hasApiAccess: true,
    hasDedicatedSupport: false,
    hasPrioritySupport: true,
    priceNaira: 50000,
    paystackPlanCode: process.env.PAYSTACK_PLAN_AGENCY || null,
  },
  Enterprise: {
    listingLimit: 999999,
    featuredListingsPerMonth: 999999,
    hasAnalytics: true,
    hasVerifiedBadge: true,
    hasAgencyBranding: true,
    hasBulkUpload: true,
    teamMemberLimit: 999999,
    hasApiAccess: true,
    hasDedicatedSupport: true,
    hasPrioritySupport: true,
    priceNaira: 100000,
    paystackPlanCode: process.env.PAYSTACK_PLAN_ENTERPRISE || null,
  },
};
