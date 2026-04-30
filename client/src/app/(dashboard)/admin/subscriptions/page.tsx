"use client";

import RequireAdminTier from "@/components/RequireAdminTier";

import { useGetSubscriptionAnalyticsQuery, useAdminUpdateSubscriptionMutation } from "@/state/api";
import { formatNaira, cn } from "@/lib/utils";
import { Crown, Users, TrendingUp, CreditCard, Home } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/custom-select";
import { useState } from "react";

const AdminSubscriptionsPage = () => {
  const { data: analytics, isLoading } = useGetSubscriptionAnalyticsQuery();
  const [updateSubscription] = useAdminUpdateSubscriptionMutation();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<string>("");

  const handleUpdatePlan = async (managerCognitoId: string) => {
    if (!selectedPlan) return;
    await updateSubscription({ managerCognitoId, plan: selectedPlan });
    setEditingId(null);
    setSelectedPlan("");
  };

  if (isLoading) return (
    <div className="flex items-center justify-center h-full py-20">
      <div className="flex flex-col items-center gap-3">
        <div className="w-7 h-7 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
        <p className="text-sm text-muted-foreground">Loading analytics...</p>
      </div>
    </div>
  );

  if (!analytics) return null;

  const statCards = [
    {
      label: "Total MRR",
      value: formatNaira(analytics.totalMrr ?? analytics.mrr),
      icon: TrendingUp,
      color: "text-emerald-600 dark:text-emerald-400",
      bg: "bg-emerald-50 dark:bg-emerald-950/50",
    },
    {
      label: "Agent Subscribers",
      value: analytics.paidSubscribers,
      icon: CreditCard,
      color: "text-blue-600 dark:text-blue-400",
      bg: "bg-blue-50 dark:bg-blue-950/50",
    },
    {
      label: "Total Managers",
      value: analytics.totalManagers,
      icon: Users,
      color: "text-purple-600 dark:text-purple-400",
      bg: "bg-purple-50 dark:bg-purple-950/50",
    },
    {
      label: "Landlord Subscribers",
      value: analytics.paidLandlordSubscribers ?? 0,
      icon: Home,
      color: "text-amber-600 dark:text-amber-400",
      bg: "bg-amber-50 dark:bg-amber-950/50",
    },
    {
      label: "Total Landlords",
      value: analytics.totalLandlords ?? 0,
      icon: Users,
      color: "text-orange-600 dark:text-orange-400",
      bg: "bg-orange-50 dark:bg-orange-950/50",
    },
    {
      label: "Overall Conversion",
      value: (analytics.totalManagers + (analytics.totalLandlords ?? 0)) > 0
        ? `${(((analytics.paidSubscribers + (analytics.paidLandlordSubscribers ?? 0)) / (analytics.totalManagers + (analytics.totalLandlords ?? 0))) * 100).toFixed(1)}%`
        : "0%",
      icon: Crown,
      color: "text-teal-600 dark:text-teal-400",
      bg: "bg-teal-50 dark:bg-teal-950/50",
    },
  ];

  const tierBadgeClass: Record<string, string> = {
    Free: "bg-muted text-muted-foreground",
    Pro: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    Agency: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
    Enterprise: "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
  };

  const statusBadgeClass: Record<string, string> = {
    Active: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    Cancelled: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
    Expired: "bg-muted text-muted-foreground",
    PastDue: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Subscriptions</h1>
        <p className="text-sm text-muted-foreground mt-1">Revenue overview and subscription management</p>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="bg-card border border-border rounded-xl p-5">
              <div className="flex items-center gap-3 mb-3">
                <div className={cn("p-2 rounded-lg", card.bg)}>
                  <Icon className={cn("w-5 h-5", card.color)} />
                </div>
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{card.label}</span>
              </div>
              <p className="text-2xl font-bold text-foreground">{card.value}</p>
            </div>
          );
        })}
      </div>

      {/* Tier Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-foreground mb-1">Agent Subscribers by Tier</h2>
          <p className="text-xs text-muted-foreground mb-4">MRR: {formatNaira(analytics.mrr)}</p>
          <div className="grid grid-cols-4 gap-4">
            {(["Free", "Pro", "Agency", "Enterprise"] as const).map((tier) => (
              <div key={tier} className="text-center">
                <p className="text-2xl font-bold text-foreground">{analytics.tiers[tier.toLowerCase() as keyof typeof analytics.tiers]}</p>
                <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full", tierBadgeClass[tier])}>
                  {tier}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-foreground mb-1">Landlord Subscribers by Tier</h2>
          <p className="text-xs text-muted-foreground mb-4">MRR: {formatNaira(analytics.landlordMrr ?? 0)}</p>
          <div className="grid grid-cols-3 gap-4">
            {(["Basic", "Professional", "Portfolio"] as const).map((tier) => {
              const key = tier.toLowerCase() as string;
              return (
                <div key={tier} className="text-center">
                  <p className="text-2xl font-bold text-foreground">{analytics.landlordTiers?.[key] ?? 0}</p>
                  <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full",
                    tier === "Basic" ? "bg-muted text-muted-foreground" :
                    tier === "Professional" ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" :
                    "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300"
                  )}>
                    {tier}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Subscriptions Table */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground">Recent Subscriptions</h2>
        </div>

        {analytics.recentSubscriptions.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-muted-foreground">
            No paid subscriptions yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left px-5 py-3 font-medium text-muted-foreground">Manager</th>
                  <th className="text-left px-5 py-3 font-medium text-muted-foreground">Plan</th>
                  <th className="text-left px-5 py-3 font-medium text-muted-foreground">Status</th>
                  <th className="text-left px-5 py-3 font-medium text-muted-foreground">Start</th>
                  <th className="text-left px-5 py-3 font-medium text-muted-foreground">End</th>
                  <th className="text-left px-5 py-3 font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody>
                {analytics.recentSubscriptions.map((sub: any) => (
                  <tr key={sub.id} className="border-b border-border last:border-0 hover:bg-muted/30">
                    <td className="px-5 py-3">
                      <p className="font-medium text-foreground">{sub.manager?.name || "Unknown"}</p>
                      <p className="text-xs text-muted-foreground">{sub.manager?.email}</p>
                    </td>
                    <td className="px-5 py-3">
                      <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full", tierBadgeClass[sub.plan])}>
                        {sub.plan}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full", statusBadgeClass[sub.status])}>
                        {sub.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {new Date(sub.startDate).toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" })}
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {new Date(sub.endDate).toLocaleDateString("en-NG", { day: "2-digit", month: "short", year: "numeric" })}
                    </td>
                    <td className="px-5 py-3">
                      {editingId === sub.manager?.cognitoId ? (
                        <div className="flex items-center gap-2">
                          <CustomSelect
                            value={selectedPlan}
                            onValueChange={setSelectedPlan}
                            placeholder="Plan"
                            options={[
                              { value: "Free", label: "Free" },
                              { value: "Pro", label: "Pro" },
                              { value: "Agency", label: "Agency" },
                              { value: "Enterprise", label: "Enterprise" },
                            ]}
                            triggerClassName="h-8 w-28 text-xs"
                          />
                          <Button size="sm" className="h-8 text-xs" onClick={() => handleUpdatePlan(sub.manager.cognitoId)}>
                            Save
                          </Button>
                          <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setEditingId(null)}>
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs"
                          onClick={() => {
                            setEditingId(sub.manager?.cognitoId);
                            setSelectedPlan(sub.plan);
                          }}
                        >
                          Change Plan
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

const AdminSubscriptionsPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "Admin"]}>
    <AdminSubscriptionsPage />
  </RequireAdminTier>
);

export default AdminSubscriptionsPageGuarded;
