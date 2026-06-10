"use client";

import {
  useGetMyLandlordSubscriptionQuery,
  useLandlordSubscribeMutation,
  useCancelLandlordSubscriptionMutation,
  useVerifyLandlordSubscriptionMutation,
  useGetAuthUserQuery,
} from "@/state/api";
import { Check, Crown, Building, Zap, AlertTriangle, ShieldCheck, Wallet, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, formatNaira } from "@/lib/utils";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { toast } from "sonner";

// Repositioned tiers: Havyn manages every property, so listing is FREE and
// UNLIMITED for everyone, and the agency fee is a flat 10% on every tier. Paid
// tiers sell premium OWNER outcomes — faster payouts, a rent-guarantee, owner
// analytics, tax statements and priority service. Keep in sync with
// server/src/lib/landlordSubscriptionTiers.ts.
const TIERS = [
  {
    name: "Basic",
    price: 0,
    icon: Building,
    color: "text-muted-foreground",
    borderColor: "border-border",
    settlement: "Rent settled in 4 days",
    features: [
      "Unlimited property listings",
      "Havyn manages everything for you",
      "Rent settled 4 days after payment",
      "Standard support",
    ],
  },
  {
    name: "Professional",
    price: 10000,
    icon: Zap,
    color: "text-blue-600 dark:text-blue-400",
    borderColor: "border-blue-500",
    popular: true,
    settlement: "Rent settled in 2 days",
    features: [
      "Faster settlement — rent in 2 days",
      "Rent guarantee eligibility",
      "Owner analytics dashboard",
      "Annual tax statements",
      "Verified owner badge",
      "Priority support",
    ],
  },
  {
    name: "Portfolio",
    price: 30000,
    icon: Crown,
    color: "text-amber-600 dark:text-amber-400",
    borderColor: "border-amber-500",
    settlement: "Instant settlement",
    features: [
      "Instant rent settlement",
      "Advanced portfolio analytics",
      "Dedicated account manager",
      "Market insights & benchmarking",
      "\"Top Host\" owner badge",
      "Everything in Professional",
    ],
  },
];

const SETTLEMENT_DAYS: Record<string, number> = { Basic: 4, Professional: 2, Portfolio: 0 };
const settlementLabel = (days: number) => (days <= 0 ? "Instant" : `${days} day${days === 1 ? "" : "s"}`);

const LandlordSubscriptionPage = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const { data: subscription, isLoading } = useGetMyLandlordSubscriptionQuery();
  const [subscribeMutation, { isLoading: isSubscribing }] = useLandlordSubscribeMutation();
  const [cancelMutation, { isLoading: isCancelling }] = useCancelLandlordSubscriptionMutation();
  const [verifySubscription] = useVerifyLandlordSubscriptionMutation();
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
          window.history.replaceState({}, "", "/landlords/subscription");
        })
        .catch(() => {
          toast.error("Payment verification failed. Please contact support if you were charged.");
        });
    }
  }, [searchParams, verifySubscription]);

  const currentPlan = subscription?.plan || "Basic";
  const settlementDays = subscription?.tierConfig?.settlementHoldDays ?? SETTLEMENT_DAYS[currentPlan] ?? 4;
  const settlement = settlementLabel(settlementDays);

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
    if (!confirm("Are you sure you want to cancel your subscription? You'll be downgraded to the Basic plan.")) return;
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

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Subscription</h1>
        <p className="text-sm text-muted-foreground mt-1">Premium owner services — Havyn manages every property for you</p>
      </div>

      {/* Current Plan Banner */}
      <div className="bg-card border border-border rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Current Plan</span>
              <span className={cn(
                "text-xs font-semibold px-2 py-0.5 rounded-full",
                currentPlan === "Basic" ? "bg-muted text-muted-foreground" :
                currentPlan === "Professional" ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" :
                "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
              )}>
                {currentPlan}
              </span>
            </div>
            <p className="text-lg font-semibold text-foreground">
              {currentPlan === "Basic" ? "Basic Plan (Free)" : `${formatNaira(TIERS.find(t => t.name === currentPlan)?.price || 0)}/month`}
            </p>
            {subscription?.endDate && currentPlan !== "Basic" && (
              <p className="text-xs text-muted-foreground mt-1">
                Renews {new Date(subscription.endDate).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}
              </p>
            )}
          </div>

          {/* Key terms */}
          <div className="flex gap-6 sm:gap-8">
            <div className="sm:text-right">
              <p className="text-xs text-muted-foreground mb-0.5">Agency fee</p>
              <p className="text-lg font-bold text-foreground sm:text-right">10%</p>
            </div>
            <div className="sm:text-right">
              <p className="text-xs text-muted-foreground mb-0.5">Settlement</p>
              <p className="text-lg font-bold text-foreground flex items-center gap-1 sm:justify-end">
                <Wallet className="w-4 h-4 text-primary-600" />
                {settlement}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Why Upgrade Section */}
      {currentPlan === "Basic" && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { icon: Wallet, title: "Faster settlement", desc: "Cut your rent settlement hold from 4 days to 2 — or get paid instantly" },
            { icon: ShieldCheck, title: "Rent guarantee", desc: "Get covered for tenant default, plus annual tax statements" },
            { icon: BarChart3, title: "Owner analytics", desc: "Track occupancy, earnings trends and per-property performance" },
          ].map((item) => (
            <div key={item.title} className="bg-card border border-border/50 rounded-xl p-4">
              <item.icon className="w-5 h-5 text-primary-600 mb-2" />
              <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
              <p className="text-xs text-muted-foreground mt-1">{item.desc}</p>
            </div>
          ))}
        </div>
      )}

      {/* Tier Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
              ) : isDowngrade || tier.name === "Basic" ? (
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
      {currentPlan !== "Basic" && subscription?.status !== "CancelPending" && (
        <div className="border border-border rounded-xl p-5 bg-card">
          <h3 className="text-sm font-semibold text-foreground mb-1">Cancel Subscription</h3>
          <p className="text-xs text-muted-foreground mb-3">
            Your plan benefits will remain active until the current billing period ends. After that, you&apos;ll be downgraded to the Basic plan.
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
            Your {currentPlan} plan will remain active until {new Date(subscription.endDate).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" })}. After that, you&apos;ll be downgraded to the Basic plan.
          </p>
        </div>
      )}
    </div>
  );
};

export default function LandlordSubscriptionPageWrapper() {
  return (
    <Suspense fallback={null}>
      <LandlordSubscriptionPage />
    </Suspense>
  );
}
