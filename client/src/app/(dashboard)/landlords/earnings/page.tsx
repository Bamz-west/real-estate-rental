"use client";

import {
  useGetLandlordAnalyticsQuery,
  useGetMyLandlordSubscriptionQuery,
  useGetPayoutBreakdownQuery,
  useGetMyPayoutsQuery,
} from "@/state/api";
import { useState } from "react";
import {
  Building,
  TrendingUp,
  Eye,
  Users,
  DollarSign,
  Home,
  Clock,
  ArrowUpRight,
  Wallet,
} from "lucide-react";
import { formatNaira } from "@/lib/utils";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

const MONTH_LABELS: Record<string, string> = {};
const now = new Date();
for (let i = 5; i >= 0; i--) {
  const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  MONTH_LABELS[key] = d.toLocaleDateString("en-NG", { month: "short" });
}

const feeTypeColors: Record<string, string> = {
  rent: "bg-emerald-500",
  agency: "bg-blue-500",
  legal: "bg-purple-500",
  service: "bg-amber-500",
};

const LandlordAnalyticsPage = () => {
  const { data: analytics, isLoading } = useGetLandlordAnalyticsQuery();
  const { data: subscription } = useGetMyLandlordSubscriptionQuery();
  const [breakdownPeriod, setBreakdownPeriod] = useState("all");
  const { data: breakdown } = useGetPayoutBreakdownQuery({ period: breakdownPeriod });
  const { data: payouts } = useGetMyPayoutsQuery({});

  const tierConfig = subscription?.tierConfig;
  const hasAnalytics = tierConfig?.hasAnalytics !== false;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full py-20">
        <div className="flex flex-col items-center gap-3">
          <div className="w-7 h-7 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">Loading analytics...</p>
        </div>
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">No analytics data available.</p>
      </div>
    );
  }

  const { summary, earningsChart, propertyPerformance } = analytics;

  const chartData = earningsChart.map((e: any) => ({
    ...e,
    label: MONTH_LABELS[e.month] || e.month,
  }));

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Analytics & Earnings</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Track your property performance, occupancy, and revenue
        </p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          {
            label: "Total Earnings",
            value: formatNaira(summary.totalEarnings),
            icon: DollarSign,
            color: "text-emerald-600",
            bgColor: "bg-emerald-50 dark:bg-emerald-950/30",
          },
          {
            label: "Pending",
            value: formatNaira(summary.pendingEarnings),
            icon: Clock,
            color: "text-amber-600",
            bgColor: "bg-amber-50 dark:bg-amber-950/30",
          },
          {
            label: "Occupancy Rate",
            value: `${summary.overallOccupancyRate}%`,
            icon: Home,
            color: "text-blue-600",
            bgColor: "bg-blue-50 dark:bg-blue-950/30",
          },
          {
            label: "Views (30d)",
            value: summary.totalViews30d.toLocaleString(),
            icon: Eye,
            color: "text-violet-600",
            bgColor: "bg-violet-50 dark:bg-violet-950/30",
          },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-card border border-border rounded-xl p-4"
          >
            <div className="flex items-center gap-2 mb-2">
              <div className={`p-1.5 rounded-lg ${card.bgColor}`}>
                <card.icon className={`w-4 h-4 ${card.color}`} />
              </div>
            </div>
            <p className="text-xl font-bold text-foreground">{card.value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{card.label}</p>
          </div>
        ))}
      </div>

      {/* Quick Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Properties", value: summary.totalProperties, icon: Building },
          { label: "Live Listings", value: summary.liveProperties, icon: ArrowUpRight },
          { label: "Active Leases", value: summary.activeLeaseCount, icon: Users },
          { label: "Expected/Mo", value: formatNaira(summary.expectedMonthlyRevenue), icon: TrendingUp },
        ].map((stat) => (
          <div key={stat.label} className="bg-card border border-border/50 rounded-xl px-4 py-3 flex items-center gap-3">
            <stat.icon className="w-4 h-4 text-muted-foreground" />
            <div>
              <p className="text-sm font-semibold text-foreground">{stat.value}</p>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Earnings Chart */}
      {hasAnalytics && chartData.length > 0 && (
        <div className="bg-card border border-border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-foreground mb-4">
            Monthly Earnings (Last 6 Months)
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} barCategoryGap="20%">
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12 }}
                  className="text-muted-foreground"
                />
                <YAxis
                  tick={{ fontSize: 12 }}
                  className="text-muted-foreground"
                  tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  formatter={(value) => [formatNaira(Number(value)), "Earnings"]}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid var(--border)",
                    background: "var(--card)",
                  }}
                />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]}>
                  {chartData.map((_: any, index: number) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={index === chartData.length - 1 ? "hsl(var(--primary))" : "hsl(var(--primary) / 0.4)"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {!hasAnalytics && (
        <div className="bg-card border border-border rounded-xl p-6 text-center">
          <TrendingUp className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
          <h3 className="text-sm font-semibold text-foreground mb-1">Advanced Analytics</h3>
          <p className="text-xs text-muted-foreground">
            Upgrade to Professional or Portfolio to unlock detailed charts and property performance insights.
          </p>
        </div>
      )}

      {/* Property Performance Table */}
      {hasAnalytics && propertyPerformance?.length > 0 && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="text-sm font-semibold text-foreground">
              Property Performance
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Property</th>
                  <th className="text-center px-3 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Units</th>
                  <th className="text-center px-3 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Occupancy</th>
                  <th className="text-center px-3 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Views (30d)</th>
                  <th className="text-right px-5 py-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">Rent/Mo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {propertyPerformance.map((p: any) => (
                  <tr key={p.propertyId} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3 font-medium text-foreground max-w-[200px] truncate">
                      {p.propertyName}
                    </td>
                    <td className="text-center px-3 py-3 text-muted-foreground">
                      {p.occupiedUnits}/{p.totalUnits}
                    </td>
                    <td className="text-center px-3 py-3">
                      <span
                        className={`inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-full ${
                          p.occupancyRate >= 80
                            ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                            : p.occupancyRate >= 50
                              ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                              : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
                        }`}
                      >
                        {p.occupancyRate}%
                      </span>
                    </td>
                    <td className="text-center px-3 py-3 text-muted-foreground">
                      {p.views30d}
                    </td>
                    <td className="text-right px-5 py-3 font-medium text-foreground">
                      {formatNaira(p.monthlyRent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* Payout Breakdown */}
      <div className="bg-card border border-border rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Wallet className="w-5 h-5 text-muted-foreground" />
            <h2 className="text-sm font-semibold text-foreground">Earnings Breakdown</h2>
          </div>
          <div className="flex gap-1.5">
            {["30d", "90d", "all"].map((p) => (
              <button
                key={p}
                onClick={() => setBreakdownPeriod(p)}
                className={`px-2.5 py-1 text-[11px] rounded-full font-medium transition-colors ${
                  breakdownPeriod === p
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-muted/80"
                }`}
              >
                {p === "30d" ? "30d" : p === "90d" ? "90d" : "All"}
              </button>
            ))}
          </div>
        </div>

        {breakdown && Object.keys(breakdown).length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Object.entries(breakdown).map(([feeType, amount]: [string, any]) => (
              <div key={feeType} className="flex items-center gap-2.5 p-3 bg-muted/50 rounded-lg">
                <div className={`w-3 h-3 rounded-full ${feeTypeColors[feeType] || "bg-gray-500"}`} />
                <div>
                  <p className="text-xs text-muted-foreground capitalize">{feeType}</p>
                  <p className="text-sm font-bold text-foreground">{formatNaira(amount || 0)}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-4">No payout data yet.</p>
        )}
      </div>

      {/* Recent Payouts */}
      {payouts && payouts.length > 0 && (
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-border">
            <h2 className="text-sm font-semibold text-foreground">Recent Payouts</h2>
          </div>
          <div className="divide-y divide-border">
            {payouts.slice(0, 10).map((payout: any) => (
              <div key={payout.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <p className="text-sm font-medium text-foreground capitalize">
                    {payout.feeType} — {payout.payment?.lease?.property?.name || payout.moveInInvoice?.application?.property?.name || "N/A"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(payout.createdAt).toLocaleDateString("en-NG", { month: "short", day: "numeric", year: "numeric" })}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-foreground">{formatNaira(payout.amount)}</p>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                    payout.status === "Completed" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" :
                    payout.status === "Pending" ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" :
                    payout.status === "Failed" ? "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300" :
                    "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                  }`}>
                    {payout.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default LandlordAnalyticsPage;
