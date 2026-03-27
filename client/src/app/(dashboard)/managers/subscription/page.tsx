"use client";

import { useGetMySubscriptionQuery, useGetManagerPropertiesQuery, useSubscribeMutation, useCancelSubscriptionMutation, useGetAuthUserQuery, useVerifySubscriptionMutation } from "@/state/api";
import { Check, Crown, Building, Zap, Shield, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, formatNaira } from "@/lib/utils";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { toast } from "sonner";

const TIERS = [
  {
    name: "Free",
    price: 0,
    icon: Building,
    color: "text-muted-foreground",
    borderColor: "border-border",
    features: [
      "5 property listings",
      "Basic profile",
      "Standard search ranking",
    ],
  },
  {
    name: "Pro",
    price: 20000,
    icon: Zap,
    color: "text-blue-600 dark:text-blue-400",
    borderColor: "border-blue-500",
    popular: true,
    features: [
      "50 property listings",
      "Verified badge",
      "Analytics dashboard",
      "Priority support",
      "2 featured listings/month",
    ],
  },
  {
    name: "Agency",
    price: 50000,
    icon: Crown,
    color: "text-amber-600 dark:text-amber-400",
    borderColor: "border-amber-500",
    features: [
      "500 property listings",
      "Agency branding",
      "5 featured listings/month",
      "Bulk property upload",
      "Team members (3)",
      "API access",
      "Everything in Pro",
    ],
  },
  {
    name: "Enterprise",
    price: 100000,
    icon: Shield,
    color: "text-purple-600 dark:text-purple-400",
    borderColor: "border-purple-500",
    features: [
      "Unlimited listings",
      "Unlimited featured listings",
      "Dedicated support",
      "Custom integrations",
      "White-label options",
      "Unlimited team members",
      "Everything in Agency",
    ],
  },
];

const SubscriptionPage = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const { data: subscription, isLoading } = useGetMySubscriptionQuery();
  const { data: properties } = useGetManagerPropertiesQuery(
    authUser?.cognitoInfo?.userId || "",
    { skip: !authUser?.cognitoInfo?.userId }
  );
  const [subscribeMutation, { isLoading: isSubscribing }] = useSubscribeMutation();
  const [cancelMutation, { isLoading: isCancelling }] = useCancelSubscriptionMutation();
  const [verifySubscription] = useVerifySubscriptionMutation();
  const searchParams = useSearchParams();
  const verifiedRef = useRef(false);

  // Verify payment with Paystack when redirected back
  useEffect(() => {
    const reference = searchParams.get("reference");
    const status = searchParams.get("status");
    const plan = searchParams.get("plan");

    if (reference && status === "success" && !verifiedRef.current) {
      verifiedRef.current = true;
      verifySubscription(reference)
        .unwrap()
        .then(() => {
          toast.success(`Successfully subscribed to ${plan}!`);
          window.history.replaceState({}, "", "/managers/subscription");
        })
        .catch(() => {
          toast.error("Payment verification failed. Please contact support if you were charged.");
        });
    }
  }, [searchParams, verifySubscription]);

  const currentPlan = subscription?.plan || "Free";
  const listingCount = properties?.length || 0;
  const listingLimit = subscription?.tierConfig?.listingLimit || 5;

  const handleSubscribe = async (plan: string) => {
    try {
      const result = await subscribeMutation({ plan }).unwrap();
      if (result.authorization_url) {
        window.location.href = result.authorization_url;
      }
    } catch {
      // Toast handled by RTK Query
    }
  };

  const handleCancel = async () => {
    if (!confirm("Are you sure you want to cancel your subscription? You'll be downgraded to the Free plan.")) return;
    await cancelMutation();
  };

  if (isLoading) return (
    <div className="flex items-center justify-center h-full py-20">
      <div className="flex flex-col items-center gap-3">
        <div className="w-7 h-7 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
        <p className="text-sm text-muted-foreground">Loading subscription...</p>
      </div>
    </div>
  );

  const usagePercent = Math.min((listingCount / listingLimit) * 100, 100);

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Subscription</h1>
        <p className="text-sm text-muted-foreground mt-1">Manage your plan and listing capacity</p>
      </div>

      {/* Current Plan Banner */}
      <div className="bg-card border border-border rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Current Plan</span>
              <span className={cn(
                "text-xs font-semibold px-2 py-0.5 rounded-full",
                currentPlan === "Free" ? "bg-muted text-muted-foreground" :
                currentPlan === "Pro" ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" :
                currentPlan === "Agency" ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" :
                "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300"
              )}>
                {currentPlan}
              </span>
            </div>
            <p className="text-lg font-semibold text-foreground">
              {currentPlan === "Free" ? "Free Plan" : `${formatNaira(TIERS.find(t => t.name === currentPlan)?.price || 0)}/month`}
            </p>
            {subscription?.endDate && currentPlan !== "Free" && (
              <p className="text-xs text-muted-foreground mt-1">
                Renews {new Date(subscription.endDate).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}
              </p>
            )}
          </div>

          {/* Listing Usage */}
          <div className="sm:text-right min-w-[200px]">
            <p className="text-xs text-muted-foreground mb-1">
              Listings: <span className="font-semibold text-foreground">{listingCount}</span> / {listingLimit >= 999999 ? "Unlimited" : listingLimit}
            </p>
            <div className="h-2 bg-muted rounded-full overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-500",
                  usagePercent >= 90 ? "bg-red-500" : usagePercent >= 70 ? "bg-amber-500" : "bg-primary"
                )}
                style={{ width: `${Math.min(usagePercent, 100)}%` }}
              />
            </div>
            {usagePercent >= 90 && (
              <p className="text-xs text-red-500 mt-1 flex items-center gap-1 sm:justify-end">
                <AlertTriangle className="w-3 h-3" />
                Approaching listing limit
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Tier Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {TIERS.map((tier) => {
          const isCurrent = currentPlan === tier.name;
          const isDowngrade = TIERS.findIndex(t => t.name === currentPlan) > TIERS.findIndex(t => t.name === tier.name);
          const Icon = tier.icon;

          return (
            <div
              key={tier.name}
              className={cn(
                "relative bg-card border rounded-xl p-5 flex flex-col transition-shadow",
                isCurrent ? `${tier.borderColor} border-2 shadow-md` : "border-border hover:shadow-sm",
              )}
            >
              {tier.popular && (
                <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[10px] font-semibold uppercase tracking-wider bg-blue-600 text-white px-3 py-0.5 rounded-full">
                  Most Popular
                </span>
              )}

              <div className="flex items-center gap-2 mb-3">
                <Icon className={cn("w-5 h-5", tier.color)} />
                <h3 className="font-semibold text-foreground">{tier.name}</h3>
              </div>

              <div className="mb-4">
                {tier.price === 0 ? (
                  <p className="text-2xl font-bold text-foreground">Free</p>
                ) : (
                  <p className="text-2xl font-bold text-foreground">
                    {formatNaira(tier.price)}
                    <span className="text-sm font-normal text-muted-foreground">/mo</span>
                  </p>
                )}
              </div>

              <ul className="space-y-2 mb-6 flex-1">
                {tier.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-sm">
                    <Check className={cn("w-4 h-4 mt-0.5 flex-shrink-0", tier.color)} />
                    <span className="text-foreground/80">{feature}</span>
                  </li>
                ))}
              </ul>

              {isCurrent ? (
                <Button variant="outline" disabled className="w-full">
                  Current Plan
                </Button>
              ) : isDowngrade || tier.name === "Free" ? (
                null
              ) : (
                <Button
                  onClick={() => handleSubscribe(tier.name)}
                  disabled={isSubscribing}
                  className="w-full"
                >
                  {isSubscribing ? "Processing..." : "Upgrade"}
                </Button>
              )}
            </div>
          );
        })}
      </div>

      {/* Cancel Section */}
      {currentPlan !== "Free" && subscription?.status !== "CancelPending" && (
        <div className="border border-border rounded-xl p-5 bg-card">
          <h3 className="text-sm font-semibold text-foreground mb-1">Cancel Subscription</h3>
          <p className="text-xs text-muted-foreground mb-3">
            Your plan benefits will remain active until the current billing period ends. After that, you&apos;ll be downgraded to the Free plan.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={handleCancel}
            disabled={isCancelling}
            className="text-red-600 hover:text-red-700 border-red-200 hover:border-red-300"
          >
            {isCancelling ? "Cancelling..." : "Cancel Subscription"}
          </Button>
        </div>
      )}

      {subscription?.status === "CancelPending" && (
        <div className="border border-amber-200 dark:border-amber-800 rounded-xl p-5 bg-amber-50 dark:bg-amber-950/30">
          <div className="flex items-center gap-2 mb-1">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <h3 className="text-sm font-semibold text-amber-800 dark:text-amber-300">Cancellation Scheduled</h3>
          </div>
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Your {currentPlan} plan will remain active until {new Date(subscription.endDate).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}. After that, you&apos;ll be downgraded to the Free plan.
          </p>
        </div>
      )}
    </div>
  );
};

export default function SubscriptionPageWrapper() {
  return (
    <Suspense fallback={null}>
      <SubscriptionPage />
    </Suspense>
  );
}
