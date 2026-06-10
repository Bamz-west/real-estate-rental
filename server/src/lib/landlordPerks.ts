import { prisma } from "./prisma";
import { LANDLORD_SUBSCRIPTION_TIERS } from "./landlordSubscriptionTiers";

// Resolve a landlord's current premium perks from their active subscription.

export async function getLandlordAgencyDiscount(
  landlordCognitoId: string | null | undefined
): Promise<number> {
  if (!landlordCognitoId) return 0;
  const sub = await prisma.landlordSubscription.findFirst({
    where: { landlordCognitoId, status: "Active" },
    select: { plan: true },
  });
  if (!sub) return 0;
  return LANDLORD_SUBSCRIPTION_TIERS[sub.plan]?.agencyFeeDiscountPct ?? 0;
}

// Settlement hold: how many days Havyn holds the landlord's rent before the
// auto-payout cron releases it. Premium tiers settle faster. No active
// subscription → Basic default. Returns a holdUntil Date, or null for instant.
const BASIC_SETTLEMENT_HOLD_DAYS = LANDLORD_SUBSCRIPTION_TIERS.Basic.settlementHoldDays;

export async function getLandlordSettlementHoldUntil(
  landlordCognitoId: string | null | undefined
): Promise<Date | null> {
  let days = BASIC_SETTLEMENT_HOLD_DAYS;
  if (landlordCognitoId) {
    const sub = await prisma.landlordSubscription.findFirst({
      where: { landlordCognitoId, status: "Active" },
      select: { plan: true },
    });
    if (sub) days = LANDLORD_SUBSCRIPTION_TIERS[sub.plan]?.settlementHoldDays ?? BASIC_SETTLEMENT_HOLD_DAYS;
  }
  if (days <= 0) return null;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}
