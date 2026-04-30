"use client";

import RequireAdminTier from "@/components/RequireAdminTier";

import { useGetAdminAnalyticsQuery } from "@/state/api";
import { Building, Users, AlertTriangle, FileCheck, ArrowUpRight, Activity, BarChart3, Wallet, CreditCard, Wrench, Key } from "lucide-react";
import { formatNaira } from "@/lib/utils";
import { motion } from "framer-motion";

const fadeIn = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5 } },
};

const stagger = {
  visible: { transition: { staggerChildren: 0.1 } },
};

const StatCard = ({
  title,
  value,
  icon: Icon,
  gradient,
  subtitle,
  trend,
}: {
  title: string;
  value: number | string;
  icon: any;
  gradient: string;
  subtitle?: string;
  trend?: string;
}) => (
  <motion.div
    variants={fadeIn}
    className="relative overflow-hidden rounded-2xl bg-card border border-border/50 p-6 shadow-sm hover:shadow-lg transition-all duration-300"
  >
    <div className={`absolute top-0 right-0 w-32 h-32 bg-gradient-to-br ${gradient} opacity-[0.07] rounded-full blur-2xl`} />
    <div className="flex items-start justify-between">
      <div className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        <p className="text-3xl font-bold tracking-tight text-foreground">{value}</p>
        {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        {trend && (
          <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-xs font-medium">
            <ArrowUpRight className="w-3 h-3" />
            {trend}
          </div>
        )}
      </div>
      <div className={`p-3 rounded-xl bg-gradient-to-br ${gradient}`}>
        <Icon className="w-6 h-6 text-white" />
      </div>
    </div>
  </motion.div>
);

const BreakdownItem = ({ label, value, color, total }: { label: string; value: number; color: string; total: number }) => {
  const pct = total > 0 ? (value / total) * 100 : 0;
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold text-foreground">{value}</span>
      </div>
      <div className="h-2 bg-muted rounded-full overflow-hidden">
        <motion.div
          className={`h-full rounded-full ${color}`}
          initial={{ width: 0 }}
          animate={{ width: `${pct}%` }}
          transition={{ duration: 1, ease: "easeOut" }}
        />
      </div>
    </div>
  );
};

const AdminDashboard = () => {
  const { data: analytics, isLoading } = useGetAdminAnalyticsQuery();

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-primary-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  const listingsTotal = analytics?.listings?.total ?? 0;
  const usersTotal = analytics?.users?.total ?? 0;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-8">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
        <p className="text-muted-foreground text-sm mt-1">Platform overview and key metrics</p>
      </div>

      {/* Stat Cards */}
      <motion.div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
        variants={stagger}
        initial="hidden"
        animate="visible"
      >
        <StatCard
          title="Total Listings"
          value={analytics?.listings?.total ?? 0}
          icon={Building}
          gradient="from-blue-500 to-blue-600"
          subtitle="All property listings"
        />
        <StatCard
          title="Pending Review"
          value={analytics?.listings?.pendingReview ?? 0}
          icon={FileCheck}
          gradient="from-amber-500 to-orange-500"
          subtitle="Awaiting approval"
        />
        <StatCard
          title="Total Users"
          value={analytics?.users?.total ?? 0}
          icon={Users}
          gradient="from-emerald-500 to-teal-500"
          subtitle="Tenants & managers"
        />
        <StatCard
          title="Open Reports"
          value={analytics?.moderation?.openReports ?? 0}
          icon={AlertTriangle}
          gradient="from-rose-500 to-pink-500"
          subtitle="Needs attention"
        />
      </motion.div>

      {/* Financial Row */}
      <motion.div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
        variants={stagger}
        initial="hidden"
        animate="visible"
      >
        <StatCard
          title="Total Revenue"
          value={formatNaira(analytics?.financial?.totalRevenue ?? 0)}
          icon={Wallet}
          gradient="from-green-500 to-emerald-600"
          subtitle="All collected payments"
        />
        <StatCard
          title="Pending Payments"
          value={formatNaira(analytics?.financial?.pendingPayments ?? 0)}
          icon={CreditCard}
          gradient="from-orange-500 to-amber-500"
          subtitle="Awaiting payment"
        />
        <StatCard
          title="Active Leases"
          value={analytics?.financial?.activeLeases ?? 0}
          icon={Key}
          gradient="from-violet-500 to-purple-600"
          subtitle="Currently running"
        />
        <StatCard
          title="Open Maintenance"
          value={analytics?.maintenance?.open ?? 0}
          icon={Wrench}
          gradient="from-cyan-500 to-blue-500"
          subtitle="Pending resolution"
        />
      </motion.div>

      {/* Detail Cards */}
      <motion.div
        className="grid grid-cols-1 lg:grid-cols-3 gap-6"
        variants={stagger}
        initial="hidden"
        animate="visible"
      >
        {/* Listings Breakdown */}
        <motion.div variants={fadeIn} className="bg-card rounded-2xl border border-border/50 p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <div className="p-2 rounded-lg bg-primary-100 dark:bg-primary-900/50">
              <BarChart3 className="w-4 h-4 text-primary-600 dark:text-primary-400" />
            </div>
            <h3 className="text-base font-semibold text-foreground">Listing Breakdown</h3>
          </div>
          <div className="space-y-4">
            <BreakdownItem label="Live" value={analytics?.listings?.live ?? 0} color="bg-emerald-500" total={listingsTotal} />
            <BreakdownItem label="Pending Review" value={analytics?.listings?.pendingReview ?? 0} color="bg-amber-500" total={listingsTotal} />
            <BreakdownItem label="Suspended" value={analytics?.listings?.suspended ?? 0} color="bg-rose-500" total={listingsTotal} />
          </div>
        </motion.div>

        {/* Users Breakdown */}
        <motion.div variants={fadeIn} className="bg-card rounded-2xl border border-border/50 p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <div className="p-2 rounded-lg bg-emerald-100 dark:bg-emerald-900/50">
              <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h3 className="text-base font-semibold text-foreground">User Breakdown</h3>
          </div>
          <div className="space-y-4">
            <BreakdownItem label="Tenants" value={analytics?.users?.totalTenants ?? 0} color="bg-blue-500" total={usersTotal} />
            <BreakdownItem label="Managers" value={analytics?.users?.totalManagers ?? 0} color="bg-violet-500" total={usersTotal} />
          </div>
          <div className="mt-6 pt-4 border-t border-border">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Total registered</span>
              <span className="font-bold text-foreground">{usersTotal}</span>
            </div>
          </div>
        </motion.div>

        {/* Applications */}
        <motion.div variants={fadeIn} className="bg-card rounded-2xl border border-border/50 p-6 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <div className="p-2 rounded-lg bg-violet-100 dark:bg-violet-900/50">
              <Activity className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            </div>
            <h3 className="text-base font-semibold text-foreground">Applications</h3>
          </div>

          <div className="flex items-end justify-between mb-6">
            <div>
              <p className="text-4xl font-bold text-foreground">{analytics?.applications?.total ?? 0}</p>
              <p className="text-sm text-muted-foreground mt-1">Total applications</p>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{analytics?.applications?.approved ?? 0}</p>
              <p className="text-sm text-muted-foreground mt-1">Approved</p>
            </div>
          </div>

          {(analytics?.applications?.total ?? 0) > 0 && (
            <div className="space-y-2">
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Approval rate</span>
                <span className="font-medium">
                  {Math.round(((analytics?.applications?.approved ?? 0) / (analytics?.applications?.total ?? 1)) * 100)}%
                </span>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <motion.div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600"
                  initial={{ width: 0 }}
                  animate={{
                    width: `${((analytics?.applications?.approved ?? 0) / (analytics?.applications?.total ?? 1)) * 100}%`,
                  }}
                  transition={{ duration: 1, ease: "easeOut" }}
                />
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </div>
  );
};

const AdminDashboardGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "Admin", "FinanceAdmin", "SupportAdmin", "ContentModerator", "SupportAgent"]}>
    <AdminDashboard />
  </RequireAdminTier>
);

export default AdminDashboardGuarded;
