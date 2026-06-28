"use client";

import * as React from "react";
import RequireAdminTier from "@/components/RequireAdminTier";
import { useGetAdminAnalyticsQuery } from "@/state/api";
import { formatNaira } from "@/lib/utils";
import { motion, useSpring, useTransform, animate } from "framer-motion";
import {
  Area, AreaChart, ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid,
  PieChart, Pie, Cell, RadialBarChart, RadialBar, PolarAngleAxis,
} from "recharts";
import { TrendingUp, ArrowUpRight, ArrowDownRight } from "lucide-react";
import {
  RevenueIcon, PropertyIcon, UsersIcon, AlertIcon, KeyIcon, WrenchIcon, ClockIcon, ReviewIcon,
} from "@/components/icons/duotone";

// ─── Animated count-up (adapted from the generated KPI pattern) ───
function CountUp({ value, format }: { value: number; format?: (n: number) => string }) {
  const mv = useSpring(0, { damping: 80, stiffness: 110 });
  const out = useTransform(mv, (latest) => (format ? format(latest) : Math.round(latest).toLocaleString()));
  React.useEffect(() => {
    const controls = animate(mv, value, { duration: 1.2, ease: "easeOut" });
    return controls.stop;
  }, [value, mv]);
  return <motion.span>{out}</motion.span>;
}

const fadeIn = { hidden: { opacity: 0, y: 16 }, visible: { opacity: 1, y: 0, transition: { duration: 0.45 } } };
const stagger = { visible: { transition: { staggerChildren: 0.08 } } };

const KPICard = ({
  title, value, icon: Icon, tint, glow, format, hint,
}: {
  title: string; value: number; icon: any; tint: string; glow: string;
  format?: (n: number) => string; hint?: string;
}) => (
  <motion.div
    variants={fadeIn}
    className="relative overflow-hidden rounded-2xl bg-card border border-border/50 p-6 shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300"
  >
    <div className={`absolute -top-8 -right-8 w-32 h-32 rounded-full blur-2xl opacity-[0.18] ${glow}`} />
    <div className="flex items-start justify-between relative">
      <div className="space-y-2 min-w-0">
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        <p className="text-3xl font-bold tracking-tight text-foreground">
          <CountUp value={value} format={format} />
        </p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className={`relative shrink-0 w-12 h-12 rounded-2xl flex items-center justify-center ${tint}`}>
        <Icon className="w-7 h-7" />
      </div>
    </div>
  </motion.div>
);

const ChartCard = ({ title, icon: Icon, children, right }: { title: string; icon?: any; children: React.ReactNode; right?: React.ReactNode }) => (
  <motion.div variants={fadeIn} className="bg-card rounded-2xl border border-border/50 p-6 shadow-sm">
    <div className="flex items-center justify-between mb-5">
      <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
        {Icon && <Icon className="w-4 h-4 text-primary-600" />} {title}
      </h3>
      {right}
    </div>
    {children}
  </motion.div>
);

const AdminDashboard = () => {
  const { data: analytics, isLoading } = useGetAdminAnalyticsQuery();

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-[3px] border-primary-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">Loading dashboard…</p>
        </div>
      </div>
    );
  }

  const listings = analytics?.listings ?? {};
  const users = analytics?.users ?? {};
  const apps = analytics?.applications ?? {};
  const fin = analytics?.financial ?? {};
  const trend: { month: string; revenue: number }[] = analytics?.revenueTrend ?? [];

  // Trend delta (last vs previous month) for the revenue chart header.
  const last = trend[trend.length - 1]?.revenue ?? 0;
  const prev = trend[trend.length - 2]?.revenue ?? 0;
  const deltaPct = prev > 0 ? Math.round(((last - prev) / prev) * 100) : last > 0 ? 100 : 0;
  const up = deltaPct >= 0;

  const listingPie = [
    { name: "Live", value: listings.live ?? 0, color: "#10b981" },
    { name: "Pending review", value: listings.pendingReview ?? 0, color: "#f59e0b" },
    { name: "Suspended", value: listings.suspended ?? 0, color: "#f43f5e" },
  ];
  const userPie = [
    { name: "Tenants", value: users.totalTenants ?? 0, color: "#3b82f6" },
    { name: "Managers", value: users.totalManagers ?? 0, color: "#8b5cf6" },
  ];
  const approvalRate = (apps.total ?? 0) > 0 ? Math.round(((apps.approved ?? 0) / apps.total) * 100) : 0;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-7">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-muted-foreground text-sm mt-1">Platform overview &amp; key metrics</p>
      </div>

      {/* KPI row */}
      <motion.div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5" variants={stagger} initial="hidden" animate="visible">
        <KPICard title="Net Revenue" value={fin.totalRevenue ?? 0} format={(n) => formatNaira(n)} icon={RevenueIcon}
          tint="bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400" glow="bg-emerald-500" hint="Havyn earnings, net of platform costs" />
        <KPICard title="Total Listings" value={listings.total ?? 0} icon={PropertyIcon}
          tint="bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400" glow="bg-blue-500"
          hint={`${listings.pendingReview ?? 0} awaiting review`} />
        <KPICard title="Total Users" value={users.total ?? 0} icon={UsersIcon}
          tint="bg-violet-50 text-violet-600 dark:bg-violet-950/40 dark:text-violet-400" glow="bg-violet-500" hint="Tenants &amp; managers" />
        <KPICard title="Open Reports" value={analytics?.moderation?.openReports ?? 0} icon={AlertIcon}
          tint="bg-rose-50 text-rose-600 dark:bg-rose-950/40 dark:text-rose-400" glow="bg-rose-500" hint="Needs attention" />
      </motion.div>

      {/* Revenue trend + listings donut */}
      <motion.div className="grid grid-cols-1 lg:grid-cols-3 gap-6" variants={stagger} initial="hidden" animate="visible">
        <div className="lg:col-span-2">
          <ChartCard
            title="Revenue trend"
            icon={TrendingUp}
            right={
              <div className={`flex items-center gap-1 text-sm font-semibold ${up ? "text-emerald-600" : "text-rose-600"}`}>
                {up ? <ArrowUpRight className="w-4 h-4" /> : <ArrowDownRight className="w-4 h-4" />}
                {up ? "+" : ""}{deltaPct}%
                <span className="text-xs font-normal text-muted-foreground ml-1">vs last month</span>
              </div>
            }
          >
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={trend} margin={{ left: -8, right: 8, top: 4, bottom: 0 }}>
                <defs>
                  <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="text-border" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 11 }} stroke="currentColor" className="text-muted-foreground" tickLine={false} axisLine={false}
                  width={64} tickFormatter={(v) => (v >= 1000 ? `₦${(v / 1000).toFixed(0)}k` : `₦${v}`)} />
                <Tooltip
                  formatter={(v: any) => [formatNaira(Number(v)), "Revenue"]}
                  contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", fontSize: 12 }}
                />
                <Area type="monotone" dataKey="revenue" stroke="#6366f1" strokeWidth={2.5} fill="url(#rev)" />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>

        <ChartCard title="Listing mix" icon={PropertyIcon}>
          <div className="relative">
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={listingPie} dataKey="value" innerRadius={58} outerRadius={82} paddingAngle={3} stroke="none">
                  {listingPie.map((e) => <Cell key={e.name} fill={e.color} />)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-bold text-foreground">{listings.total ?? 0}</span>
              <span className="text-xs text-muted-foreground">listings</span>
            </div>
          </div>
          <div className="space-y-1.5 mt-3">
            {listingPie.map((e) => (
              <div key={e.name} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: e.color }} /> {e.name}
                </span>
                <span className="font-semibold text-foreground">{e.value}</span>
              </div>
            ))}
          </div>
        </ChartCard>
      </motion.div>

      {/* Users donut + approval radial + operational stats */}
      <motion.div className="grid grid-cols-1 lg:grid-cols-3 gap-6" variants={stagger} initial="hidden" animate="visible">
        <ChartCard title="User base" icon={UsersIcon}>
          <div className="relative">
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={userPie} dataKey="value" innerRadius={52} outerRadius={76} paddingAngle={3} stroke="none">
                  {userPie.map((e) => <Cell key={e.name} fill={e.color} />)}
                </Pie>
                <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--card))", fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-bold text-foreground">{users.total ?? 0}</span>
              <span className="text-xs text-muted-foreground">users</span>
            </div>
          </div>
          <div className="space-y-1.5 mt-3">
            {userPie.map((e) => (
              <div key={e.name} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: e.color }} /> {e.name}
                </span>
                <span className="font-semibold text-foreground">{e.value}</span>
              </div>
            ))}
          </div>
        </ChartCard>

        <ChartCard title="Application approvals" icon={ReviewIcon}>
          <div className="relative">
            <ResponsiveContainer width="100%" height={180}>
              <RadialBarChart innerRadius="72%" outerRadius="100%" data={[{ value: approvalRate, fill: "#10b981" }]} startAngle={90} endAngle={-270}>
                <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
                <RadialBar dataKey="value" cornerRadius={12} background={{ fill: "hsl(var(--muted))" }} />
              </RadialBarChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-bold text-foreground">{approvalRate}%</span>
              <span className="text-xs text-muted-foreground">approved</span>
            </div>
          </div>
          <div className="flex items-center justify-between text-sm mt-3">
            <span className="text-muted-foreground">Total applications</span>
            <span className="font-semibold text-foreground">{apps.total ?? 0}</span>
          </div>
          <div className="flex items-center justify-between text-sm mt-1.5">
            <span className="text-muted-foreground">Approved</span>
            <span className="font-semibold text-emerald-600">{apps.approved ?? 0}</span>
          </div>
        </ChartCard>

        <ChartCard title="Operations">
          <div className="space-y-3">
            <OpRow icon={RevenueIcon} tint="text-amber-600 bg-amber-50 dark:bg-amber-950/40" label="Pending payments" value={formatNaira(fin.pendingPayments ?? 0)} />
            <OpRow icon={KeyIcon} tint="text-violet-600 bg-violet-50 dark:bg-violet-950/40" label="Active leases" value={String(fin.activeLeases ?? 0)} />
            <OpRow icon={WrenchIcon} tint="text-blue-600 bg-blue-50 dark:bg-blue-950/40" label="Open maintenance" value={String(analytics?.maintenance?.open ?? 0)} />
            <OpRow icon={ClockIcon} tint="text-rose-600 bg-rose-50 dark:bg-rose-950/40" label="Open reports" value={String(analytics?.moderation?.openReports ?? 0)} />
          </div>
        </ChartCard>
      </motion.div>
    </div>
  );
};

function OpRow({ icon: Icon, tint, label, value }: { icon: any; tint: string; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="flex items-center gap-3">
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${tint}`}><Icon className="w-5 h-5" /></span>
        <span className="text-sm text-muted-foreground">{label}</span>
      </span>
      <span className="text-sm font-semibold text-foreground">{value}</span>
    </div>
  );
}

const AdminDashboardGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "Admin", "FinanceAdmin", "SupportAdmin", "ContentModerator", "SupportAgent"]}>
    <AdminDashboard />
  </RequireAdminTier>
);

export default AdminDashboardGuarded;
