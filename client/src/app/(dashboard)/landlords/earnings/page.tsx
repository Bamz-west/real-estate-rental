"use client";

import * as React from "react";
import { useState } from "react";
import {
  useGetLandlordAnalyticsQuery,
  useGetMyLandlordSubscriptionQuery,
  useGetPayoutBreakdownQuery,
  useGetMyPayoutsQuery,
} from "@/state/api";
import Link from "next/link";
import { Eye, ArrowUpRight, Building, Users, TrendingUp, Lock, AlertTriangle, RefreshCw, Wallet, Sparkles, ArrowRight, CalendarClock, Scale, TrendingDown } from "lucide-react";
import { formatNaira } from "@/lib/utils";
import { motion, useSpring, useTransform, animate } from "framer-motion";
import {
  Area, AreaChart, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from "recharts";
import { RevenueIcon, ClockIcon, KeyIcon, RevenuePulseIcon } from "@/components/icons/duotone";

const MONTH_LABELS: Record<string, string> = {};
{
  const now = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    MONTH_LABELS[key] = d.toLocaleDateString("en-NG", { month: "short" });
  }
}

const FEE_COLORS: Record<string, string> = {
  rent: "#10b981",
  agency: "#3b82f6",
  legal: "#8b5cf6",
  service: "#f59e0b",
};

// Animated count-up for the headline figures.
function CountUp({ value, format }: { value: number; format?: (n: number) => string }) {
  const mv = useSpring(0, { damping: 80, stiffness: 110 });
  const out = useTransform(mv, (l) => (format ? format(l) : Math.round(l).toLocaleString()));
  React.useEffect(() => {
    const c = animate(mv, value, { duration: 1.1, ease: "easeOut" });
    return c.stop;
  }, [value, mv]);
  return <motion.span>{out}</motion.span>;
}

const fadeIn = { hidden: { opacity: 0, y: 16 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45 } } };
const stagger = { visible: { transition: { staggerChildren: 0.08 } } };

const KPICard = ({ title, value, icon: Icon, tint, glow, format, hint }: {
  title: string; value: number; icon: any; tint: string; glow: string;
  format?: (n: number) => string; hint?: string;
}) => (
  <motion.div variants={fadeIn} className="relative overflow-hidden rounded-2xl bg-card border border-border/50 p-5 shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300">
    <div className={`absolute -top-8 -right-8 w-28 h-28 rounded-full blur-2xl opacity-[0.18] ${glow}`} />
    <div className="flex items-start justify-between relative">
      <div className="min-w-0 space-y-1.5">
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        <p className="text-2xl font-bold tracking-tight text-foreground"><CountUp value={value} format={format} /></p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className={`shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center ${tint}`}><Icon className="w-6 h-6" /></div>
    </div>
  </motion.div>
);

const LandlordAnalyticsPage = () => {
  const { data: analytics, isLoading, isError, error, refetch } = useGetLandlordAnalyticsQuery();
  const { data: subscription } = useGetMyLandlordSubscriptionQuery();
  const [breakdownPeriod, setBreakdownPeriod] = useState("all");
  const { data: breakdown } = useGetPayoutBreakdownQuery({ period: breakdownPeriod });
  const { data: payouts } = useGetMyPayoutsQuery({});

  const hasAnalytics = subscription?.tierConfig?.hasAnalytics !== false;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full py-20">
        <div className="flex flex-col items-center gap-3">
          <div className="w-7 h-7 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">Loading analytics…</p>
        </div>
      </div>
    );
  }

  // Subscription gate: the API returns 403 + ANALYTICS_UPGRADE_REQUIRED for
  // Basic landlords. Show a clean upsell (not a generic error) with a CTA to
  // the subscription page.
  const errStatus = (error as { status?: number } | undefined)?.status;
  const errCode = (error as { data?: { code?: string } } | undefined)?.data?.code;
  const needsUpgrade = errStatus === 403 || errCode === "ANALYTICS_UPGRADE_REQUIRED";

  if (isError && needsUpgrade) {
    return (
      <div className="p-4 sm:p-6 max-w-5xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-foreground">Analytics &amp; Earnings</h1>
          <p className="text-sm text-muted-foreground mt-1">Your portfolio performance, occupancy &amp; revenue at a glance</p>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-border/50 bg-card shadow-sm">
          <div className="absolute -top-16 -right-16 w-56 h-56 rounded-full bg-primary-500/10 blur-3xl" />
          <div className="relative p-8 sm:p-12 text-center max-w-lg mx-auto">
            <div className="w-14 h-14 mx-auto mb-5 rounded-2xl bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center shadow-lg shadow-primary-500/30">
              <Lock className="w-7 h-7 text-white" />
            </div>
            <h2 className="text-xl font-bold text-foreground mb-2">Owner analytics is a premium feature</h2>
            <p className="text-sm text-muted-foreground mb-6">
              Upgrade to <span className="font-semibold text-foreground">Professional</span> or{" "}
              <span className="font-semibold text-foreground">Portfolio</span> to unlock earnings trends, fee
              breakdowns, occupancy tracking and per-property performance insights.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-7 text-left">
              {[
                { icon: TrendingUp, label: "Earnings trends" },
                { icon: Wallet, label: "Fee breakdowns" },
                { icon: Building, label: "Per-property insights" },
              ].map((f) => (
                <div key={f.label} className="flex items-center gap-2 rounded-xl border border-border/50 bg-muted/30 px-3 py-2.5">
                  <f.icon className="w-4 h-4 text-primary-600 shrink-0" />
                  <span className="text-xs font-medium text-foreground">{f.label}</span>
                </div>
              ))}
            </div>
            <Link
              href="/landlords/subscription"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-700 text-white text-sm font-semibold hover:bg-primary-800 transition-colors shadow-sm"
            >
              <Sparkles className="w-4 h-4" /> View plans
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Proper error handling: network/server failure → recoverable state.
  if (isError || !analytics) {
    return (
      <div className="p-6 max-w-6xl mx-auto">
        <div className="bg-card border border-border/50 rounded-2xl p-10 text-center max-w-md mx-auto">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-rose-50 dark:bg-rose-950/40 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-rose-600" />
          </div>
          <h2 className="text-lg font-semibold text-foreground mb-1">Couldn&apos;t load your analytics</h2>
          <p className="text-sm text-muted-foreground mb-5">
            {isError ? "Something went wrong fetching your earnings. This is usually temporary." : "No analytics data is available yet."}
          </p>
          <button onClick={() => refetch()} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary-700 text-white text-sm font-medium hover:bg-primary-800 transition-colors">
            <RefreshCw className="w-4 h-4" /> Try again
          </button>
        </div>
      </div>
    );
  }

  const { summary, earningsChart, propertyPerformance } = analytics;
  const chartData = (earningsChart || []).map((e: any) => ({ ...e, label: MONTH_LABELS[e.month] || e.month }));

  const breakdownData = breakdown
    ? Object.entries(breakdown)
        .map(([feeType, amount]: [string, any]) => ({ name: feeType, value: Number(amount) || 0, color: FEE_COLORS[feeType] || "#94a3b8" }))
        .filter((d) => d.value > 0)
    : [];
  const breakdownTotal = breakdownData.reduce((s, d) => s + d.value, 0);

  return (
    <div className="p-4 sm:p-6 max-w-6xl mx-auto space-y-7">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Analytics &amp; Earnings</h1>
        <p className="text-sm text-muted-foreground mt-1">Your portfolio performance, occupancy &amp; revenue at a glance</p>
      </div>

      {/* Headline KPIs */}
      <motion.div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" variants={stagger} initial="hidden" animate="visible">
        <KPICard title="Total Earnings" value={summary.totalEarnings} format={(n) => formatNaira(Math.round(n))} icon={RevenueIcon}
          tint="bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400" glow="bg-emerald-500" hint="Settled to you" />
        <KPICard title="Pending" value={summary.pendingEarnings} format={(n) => formatNaira(Math.round(n))} icon={ClockIcon}
          tint="bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400" glow="bg-amber-500" hint="Awaiting settlement" />
        <KPICard title="Occupancy" value={summary.overallOccupancyRate} format={(n) => `${Math.round(n)}%`} icon={KeyIcon}
          tint="bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400" glow="bg-blue-500" hint={`${summary.activeLeaseCount} active leases`} />
        <KPICard title="Expected / mo" value={summary.expectedMonthlyRevenue} format={(n) => formatNaira(Math.round(n))} icon={RevenuePulseIcon}
          tint="bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400" glow="bg-violet-500" hint="At full occupancy" />
      </motion.div>

      {/* Secondary stat strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Properties", value: summary.totalProperties, icon: Building },
          { label: "Live listings", value: summary.liveProperties, icon: ArrowUpRight },
          { label: "Active leases", value: summary.activeLeaseCount, icon: Users },
          { label: "Views (30d)", value: (summary.totalViews30d ?? 0).toLocaleString(), icon: Eye },
        ].map((s) => (
          <div key={s.label} className="bg-card border border-border/50 rounded-xl px-4 py-3 flex items-center gap-3">
            <span className="w-8 h-8 rounded-lg bg-muted flex items-center justify-center"><s.icon className="w-4 h-4 text-muted-foreground" /></span>
            <div>
              <p className="text-sm font-bold text-foreground">{s.value}</p>
              <p className="text-xs text-muted-foreground">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {hasAnalytics ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Revenue trend */}
          <div className="lg:col-span-2 bg-card border border-border/50 rounded-2xl p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground mb-5">
              <TrendingUp className="w-4 h-4 text-primary-600" /> Monthly earnings
            </h2>
            {chartData.length === 0 ? (
              <div className="h-[260px] flex items-center justify-center text-sm text-muted-foreground">No earnings recorded yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={chartData} margin={{ left: -8, right: 8, top: 4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="earn" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false} />
                  <YAxis tick={{ fontSize: 11 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false}
                    width={56} tickFormatter={(v) => (v >= 1000 ? `₦${(v / 1000).toFixed(0)}k` : `₦${v}`)} />
                  <Tooltip formatter={(v: any) => [formatNaira(Math.round(Number(v))), "Earnings"]}
                    contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", fontSize: 12 }} />
                  <Area type="monotone" dataKey="amount" stroke="#10b981" strokeWidth={2.5} fill="url(#earn)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Earnings breakdown donut */}
          <div className="bg-card border border-border/50 rounded-2xl p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h2 className="flex items-center gap-2 text-base font-semibold text-foreground"><Wallet className="w-4 h-4 text-primary-600" /> Breakdown</h2>
              <div className="flex gap-1">
                {["30d", "90d", "all"].map((p) => (
                  <button key={p} onClick={() => setBreakdownPeriod(p)}
                    className={`px-2 py-0.5 text-[11px] rounded-full font-medium transition-colors ${breakdownPeriod === p ? "bg-primary-700 text-white" : "bg-muted text-muted-foreground hover:bg-muted/80"}`}>
                    {p === "all" ? "All" : p}
                  </button>
                ))}
              </div>
            </div>
            {breakdownData.length === 0 ? (
              <div className="h-[200px] flex items-center justify-center text-sm text-muted-foreground">No payouts yet.</div>
            ) : (
              <>
                <div className="relative">
                  <ResponsiveContainer width="100%" height={180}>
                    <PieChart>
                      <Pie data={breakdownData} dataKey="value" innerRadius={54} outerRadius={78} paddingAngle={3} stroke="none">
                        {breakdownData.map((e) => <Cell key={e.name} fill={e.color} />)}
                      </Pie>
                      <Tooltip formatter={(v: any) => formatNaira(Math.round(Number(v)))}
                        contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-base font-bold text-foreground">{formatNaira(Math.round(breakdownTotal))}</span>
                    <span className="text-xs text-muted-foreground">total</span>
                  </div>
                </div>
                <div className="space-y-1.5 mt-3">
                  {breakdownData.map((e) => (
                    <div key={e.name} className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 text-muted-foreground capitalize">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ background: e.color }} /> {e.name}
                      </span>
                      <span className="font-semibold text-foreground">{formatNaira(Math.round(e.value))}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-card border border-border/50 rounded-2xl p-8 text-center">
          <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-primary-50 dark:bg-primary-950/40 flex items-center justify-center">
            <Lock className="w-6 h-6 text-primary-600" />
          </div>
          <h3 className="text-base font-semibold text-foreground mb-1">Unlock owner analytics</h3>
          <p className="text-sm text-muted-foreground max-w-sm mx-auto">
            Upgrade to Professional or Portfolio for earnings trends, breakdowns, and per-property performance insights.
          </p>
        </div>
      )}

      {/* Property performance */}
      {hasAnalytics && propertyPerformance?.length > 0 && (
        <div className="bg-card border border-border/50 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-border/50">
            <h2 className="text-base font-semibold text-foreground">Property performance</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/50 bg-muted/30 text-xs text-muted-foreground uppercase tracking-wider">
                  <th className="text-left px-5 py-3 font-medium">Property</th>
                  <th className="text-center px-3 py-3 font-medium">Units</th>
                  <th className="text-left px-3 py-3 font-medium min-w-[160px]">Occupancy</th>
                  <th className="text-center px-3 py-3 font-medium">Views (30d)</th>
                  <th className="text-right px-5 py-3 font-medium">Rent / mo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {propertyPerformance.map((p: any) => (
                  <tr key={p.propertyId} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-3 font-medium text-foreground max-w-[200px] truncate">{p.propertyName}</td>
                    <td className="text-center px-3 py-3 text-muted-foreground">{p.occupiedUnits}/{p.totalUnits}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden min-w-[70px]">
                          <div className={`h-full rounded-full ${p.occupancyRate >= 80 ? "bg-emerald-500" : p.occupancyRate >= 50 ? "bg-amber-500" : "bg-rose-500"}`}
                            style={{ width: `${Math.min(100, p.occupancyRate)}%` }} />
                        </div>
                        <span className="text-xs font-semibold text-foreground tabular-nums w-9 text-right">{p.occupancyRate}%</span>
                      </div>
                    </td>
                    <td className="text-center px-3 py-3 text-muted-foreground">{p.views30d}</td>
                    <td className="text-right px-5 py-3 font-medium text-foreground">{formatNaira(p.monthlyRent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Advanced analytics — Portfolio tier only */}
      {analytics.advanced && (
        <div className="space-y-6">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider bg-gradient-to-r from-amber-500 to-amber-600 text-white px-2 py-0.5 rounded-full">Portfolio</span>
            <h2 className="text-base font-semibold text-foreground">Advanced insights</h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Revenue forecast */}
            <div className="bg-card border border-border/50 rounded-2xl p-6 shadow-sm">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground mb-4">
                <TrendingUp className="w-4 h-4 text-primary-600" /> Revenue forecast
                <span className="text-xs font-normal text-muted-foreground">next 3 months</span>
              </h3>
              <div className="grid grid-cols-3 gap-3">
                {analytics.advanced.revenueForecast.map((m: any, i: number) => (
                  <div key={i} className="rounded-xl border border-border/50 bg-muted/20 p-3 text-center">
                    <p className="text-xs text-muted-foreground mb-1">{m.month}</p>
                    <p className="text-sm font-bold text-foreground">{formatNaira(m.expected)}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground mt-3">Projected rent from leases active through each month — declines as leases expire.</p>
            </div>

            {/* Lease-expiry forecast */}
            <div className="bg-card border border-border/50 rounded-2xl p-6 shadow-sm">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground mb-4">
                <CalendarClock className="w-4 h-4 text-primary-600" /> Upcoming lease expiries
                <span className="text-xs font-normal text-muted-foreground">next 90 days</span>
              </h3>
              {analytics.advanced.leaseExpiries.length === 0 ? (
                <div className="h-[120px] flex items-center justify-center text-sm text-muted-foreground">No leases expiring in the next 90 days.</div>
              ) : (
                <div className="space-y-2 max-h-[200px] overflow-y-auto">
                  {analytics.advanced.leaseExpiries.map((l: any, i: number) => (
                    <div key={i} className="flex items-center justify-between gap-3 rounded-xl border border-border/50 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{l.propertyName}</p>
                        <p className="text-xs text-muted-foreground">{new Date(l.endDate).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" })}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-semibold text-foreground">{formatNaira(l.rent)}</p>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${l.daysUntil <= 30 ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"}`}>
                          in {l.daysUntil}d
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Market benchmark */}
          <div className="bg-card border border-border/50 rounded-2xl p-6 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground mb-1">
              <Scale className="w-4 h-4 text-primary-600" /> Market benchmark
            </h3>
            <p className="text-xs text-muted-foreground mb-4">Your average rent vs. the live-market average for the same property type.</p>
            {analytics.advanced.marketBenchmark.length === 0 ? (
              <div className="text-sm text-muted-foreground">No benchmark data available.</div>
            ) : (
              <div className="space-y-4">
                {analytics.advanced.marketBenchmark.map((b: any, i: number) => {
                  const max = Math.max(b.yourAvg, b.marketAvg, 1);
                  return (
                    <div key={i}>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-sm font-medium text-foreground capitalize">{String(b.type).replace(/([A-Z])/g, " $1").trim()}</span>
                        <span className={`flex items-center gap-1 text-xs font-semibold ${b.deltaPct > 0 ? "text-emerald-600" : b.deltaPct < 0 ? "text-rose-600" : "text-muted-foreground"}`}>
                          {b.deltaPct > 0 ? <ArrowUpRight className="w-3 h-3" /> : b.deltaPct < 0 ? <TrendingDown className="w-3 h-3" /> : null}
                          {b.deltaPct > 0 ? "+" : ""}{b.deltaPct}% vs market
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] w-12 text-muted-foreground shrink-0">You</span>
                          <div className="flex-1 h-2.5 bg-muted rounded-full overflow-hidden"><div className="h-full bg-primary-600 rounded-full" style={{ width: `${(b.yourAvg / max) * 100}%` }} /></div>
                          <span className="text-xs font-semibold text-foreground tabular-nums w-20 text-right">{formatNaira(b.yourAvg)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] w-12 text-muted-foreground shrink-0">Market</span>
                          <div className="flex-1 h-2.5 bg-muted rounded-full overflow-hidden"><div className="h-full bg-muted-foreground/40 rounded-full" style={{ width: `${(b.marketAvg / max) * 100}%` }} /></div>
                          <span className="text-xs font-medium text-muted-foreground tabular-nums w-20 text-right">{formatNaira(b.marketAvg)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Recent payouts */}
      {payouts && payouts.length > 0 && (
        <div className="bg-card border border-border/50 rounded-2xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-border/50">
            <h2 className="text-base font-semibold text-foreground">Recent payouts</h2>
          </div>
          <div className="divide-y divide-border/50">
            {payouts.slice(0, 10).map((payout: any) => (
              <div key={payout.id} className="flex items-center justify-between px-5 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground capitalize truncate">
                    {payout.feeType} — {payout.payment?.lease?.property?.name || payout.moveInInvoice?.application?.property?.name || "N/A"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(payout.createdAt).toLocaleDateString("en-NG", { month: "short", day: "numeric", year: "numeric" })}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-semibold text-foreground">{formatNaira(payout.amount)}</p>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                    payout.status === "Completed" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" :
                    payout.status === "Pending" ? "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" :
                    payout.status === "Failed" ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" :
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
