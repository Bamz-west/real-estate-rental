"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import AdminExportButton from "@/components/AdminExportButton";
import { useGetFinancialOverviewQuery } from "@/state/api";
import Header from "@/components/Header";
import { motion } from "framer-motion";
import Link from "next/link";
import {
  DollarSign,
  TrendingUp,
  Wallet,
  Shield,
  AlertTriangle,
  ArrowRight,
  Clock,
  CheckCircle,
  XCircle,
  Send,
} from "lucide-react";

const statCards = [
  { key: "netRevenue", label: "Net Revenue", icon: TrendingUp, color: "text-emerald-600 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-950/30" },
  { key: "grossRevenue", label: "Gross Revenue", icon: DollarSign, color: "text-blue-600 dark:text-blue-400", bg: "bg-blue-50 dark:bg-blue-950/30" },
  { key: "escrowBalance", label: "Escrow Balance", icon: Shield, color: "text-purple-600 dark:text-purple-400", bg: "bg-purple-50 dark:bg-purple-950/30" },
  { key: "outstandingBalance", label: "Outstanding", icon: AlertTriangle, color: "text-amber-600 dark:text-amber-400", bg: "bg-amber-50 dark:bg-amber-950/30" },
];

// Friendly labels for RevenueLedger entry types (the keys returned in
// overview.revenueByType). These are Havyn's revenue streams — they sum to
// Gross Revenue, so agency/legal/service/commission are all visible here.
const REVENUE_SOURCE_LABELS: Record<string, string> = {
  RevenueRentCommission: "Rent commission",
  RevenueApplicationFee: "Application fees",
  RevenueLegalFee: "Legal / agreement fees",
  RevenueServiceFee: "Service fees",
  RevenueAgencyFee: "Agency fees",
  RevenueBookingCommission: "Booking commission",
  RevenueLatePenalty: "Late penalties",
  RevenueListingPromotion: "Listing promotions",
  RevenueSubscription: "Subscriptions",
};

const payoutStatusConfig: Record<string, { icon: any; color: string }> = {
  Pending: { icon: Clock, color: "text-amber-600" },
  Sent: { icon: Send, color: "text-blue-600" },
  Completed: { icon: CheckCircle, color: "text-emerald-600" },
  Failed: { icon: XCircle, color: "text-rose-600" },
};

const AdminFinancePage = () => {
  const { data, isLoading } = useGetFinancialOverviewQuery();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const overview = data || {
    netRevenue: 0,
    grossRevenue: 0,
    platformCosts: 0,
    revenueByType: {} as Record<string, number>,
    escrowBalance: 0,
    outstandingBalance: 0,
    payoutsByStatus: {},
    monthlyRevenue: [],
  };

  const revenueSources = Object.entries(
    (overview.revenueByType as Record<string, number>) || {}
  )
    .filter(([, amount]) => amount !== 0)
    .sort(([, a], [, b]) => b - a);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      <Header
        title="Financial Overview"
        subTitle="Havyn revenue (net of platform costs), payouts, and escrow at a glance"
        action={
          <AdminExportButton
            endpoint="admin/financial/pnl/export"
            filename="havyn-pnl.csv"
            label="Export P&L"
            withDateRange
          />
        }
      />

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card, i) => {
          const Icon = card.icon;
          const value = overview[card.key as keyof typeof overview] as number;
          return (
            <motion.div
              key={card.key}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              className="bg-card rounded-2xl border border-border/50 p-5"
            >
              <div className="flex items-center gap-3 mb-3">
                <div className={`p-2 rounded-xl ${card.bg}`}>
                  <Icon className={`w-5 h-5 ${card.color}`} />
                </div>
                <span className="text-sm text-muted-foreground">{card.label}</span>
              </div>
              <p className="text-2xl font-bold text-foreground">
                {"\u20A6"}{value?.toLocaleString() || "0"}
              </p>
            </motion.div>
          );
        })}
      </div>

      {/* Revenue by Source */}
      {revenueSources.length > 0 && (
        <div className="bg-card rounded-2xl border border-border/50 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-foreground">Revenue by Source</h3>
            <span className="text-xs text-muted-foreground">
              Sums to Gross Revenue {"₦"}{overview.grossRevenue?.toLocaleString() || "0"}
            </span>
          </div>
          <div className="space-y-2">
            {revenueSources.map(([type, amount]) => {
              const maxAmount = revenueSources[0][1] || 1;
              const pct = maxAmount > 0 ? (amount / maxAmount) * 100 : 0;
              return (
                <div key={type} className="flex items-center gap-3">
                  <span className="text-sm text-muted-foreground w-44 shrink-0 truncate">
                    {REVENUE_SOURCE_LABELS[type] || type}
                  </span>
                  <div className="flex-1 bg-muted rounded-full h-5 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(pct, 2)}%` }}
                      transition={{ duration: 0.6, ease: "easeOut" }}
                      className="h-full bg-emerald-600 rounded-full"
                    />
                  </div>
                  <span className="text-sm font-semibold text-foreground w-28 text-right shrink-0">
                    {"₦"}{amount.toLocaleString()}
                  </span>
                </div>
              );
            })}
          </div>
          {overview.platformCosts > 0 && (
            <p className="text-xs text-muted-foreground mt-4 pt-3 border-t border-border/50">
              Net Revenue {"₦"}{overview.netRevenue?.toLocaleString() || "0"} = Gross {"₦"}
              {overview.grossRevenue?.toLocaleString() || "0"} less {"₦"}
              {overview.platformCosts?.toLocaleString() || "0"} platform costs (Paystack, SMS/email, KYC, AI).
            </p>
          )}
        </div>
      )}

      {/* Payout Status Breakdown */}
      <div className="bg-card rounded-2xl border border-border/50 p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-foreground">Payout Status</h3>
          <Link
            href="/admin/finance/payouts"
            className="text-sm text-primary-600 hover:text-primary-700 flex items-center gap-1"
          >
            View all <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {Object.entries(payoutStatusConfig).map(([status, config]) => {
            const StatusIcon = config.icon;
            const data = overview.payoutsByStatus?.[status] || { amount: 0, count: 0 };
            return (
              <div key={status} className="flex items-center gap-3 p-3 bg-muted/50 rounded-xl">
                <StatusIcon className={`w-5 h-5 ${config.color}`} />
                <div>
                  <p className="text-sm font-medium text-foreground">{status}</p>
                  <p className="text-xs text-muted-foreground">
                    {data.count} &middot; {"\u20A6"}{data.amount?.toLocaleString() || "0"}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Monthly Revenue Chart */}
      {overview.monthlyRevenue?.length > 0 && (
        <div className="bg-card rounded-2xl border border-border/50 p-6">
          <h3 className="text-lg font-semibold text-foreground mb-4">Monthly Revenue</h3>
          <div className="space-y-2">
            {overview.monthlyRevenue.map((item: { month: string; amount: number }) => {
              const maxAmount = Math.max(...overview.monthlyRevenue.map((m: any) => m.amount));
              const pct = maxAmount > 0 ? (item.amount / maxAmount) * 100 : 0;
              return (
                <div key={item.month} className="flex items-center gap-3">
                  <span className="text-xs text-muted-foreground w-20 shrink-0">{item.month}</span>
                  <div className="flex-1 bg-muted rounded-full h-6 overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.6, ease: "easeOut" }}
                      className="h-full bg-primary-600 rounded-full flex items-center justify-end px-2"
                    >
                      {pct > 25 && (
                        <span className="text-[10px] font-medium text-white">
                          {"\u20A6"}{item.amount.toLocaleString()}
                        </span>
                      )}
                    </motion.div>
                  </div>
                  {pct <= 25 && (
                    <span className="text-xs text-muted-foreground">
                      {"\u20A6"}{item.amount.toLocaleString()}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Quick Links */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { href: "/admin/finance/payouts", label: "Payout Management", desc: "View, trigger, and retry payouts", icon: Wallet },
          { href: "/admin/finance/escrow", label: "Escrow Holds", desc: "Security deposits and escrow management", icon: Shield },
          { href: "/admin/finance/transactions", label: "Transaction Log", desc: "Unified payment and payout history", icon: DollarSign },
        ].map((link, i) => {
          const Icon = link.icon;
          return (
            <motion.div
              key={link.href}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 + i * 0.05 }}
            >
              <Link
                href={link.href}
                className="block bg-card rounded-2xl border border-border/50 p-5 hover:border-primary-300 dark:hover:border-primary-700 transition-colors group"
              >
                <Icon className="w-6 h-6 text-muted-foreground group-hover:text-primary-600 mb-2 transition-colors" />
                <h4 className="font-semibold text-foreground">{link.label}</h4>
                <p className="text-sm text-muted-foreground mt-1">{link.desc}</p>
              </Link>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};

const AdminFinancePageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "FinanceAdmin"]}>
    <AdminFinancePage />
  </RequireAdminTier>
);

export default AdminFinancePageGuarded;
