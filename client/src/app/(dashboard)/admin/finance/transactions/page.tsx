"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import AdminExportButton from "@/components/AdminExportButton";
import { useGetTransactionLogQuery } from "@/state/api";
import Header from "@/components/Header";
import { motion } from "framer-motion";
import { useState } from "react";
import {
  CreditCard,
  Send,
  Shield,
  RotateCcw,
  ArrowLeft,
  ArrowRight,
} from "lucide-react";
import Link from "next/link";

const typeConfig: Record<string, { icon: any; color: string; bg: string }> = {
  payment: { icon: CreditCard, color: "text-emerald-700 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-950/30" },
  payout: { icon: Send, color: "text-blue-700 dark:text-blue-400", bg: "bg-blue-50 dark:bg-blue-950/30" },
  escrow: { icon: Shield, color: "text-purple-700 dark:text-purple-400", bg: "bg-purple-50 dark:bg-purple-950/30" },
  refund: { icon: RotateCcw, color: "text-rose-700 dark:text-rose-400", bg: "bg-rose-50 dark:bg-rose-950/30" },
};

const AdminTransactionsPage = () => {
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const { data, isLoading } = useGetTransactionLogQuery({
    page,
    type: typeFilter || undefined,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
  });

  const transactions = data?.transactions || [];
  const pagination = data?.pagination || { total: 0, page: 1, totalPages: 1 };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/admin/finance" className="p-1.5 hover:bg-muted rounded-lg transition-colors">
          <ArrowLeft className="w-5 h-5 text-muted-foreground" />
        </Link>
        <Header
          title="Transaction Log"
          subTitle={`${pagination.total} transactions`}
          action={
            <AdminExportButton
              endpoint="admin/financial/payments/export"
              filename="havyn-payments.csv"
              label="Export payments"
              withDateRange
            />
          }
        />
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {["", "payment", "payout", "escrow", "refund"].map((t) => (
            <button
              key={t}
              onClick={() => { setTypeFilter(t); setPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                typeFilter === t
                  ? "bg-primary-700 text-white"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {t === "" ? "All" : t.charAt(0).toUpperCase() + t.slice(1) + "s"}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <input
            type="date"
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
            className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
            className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs"
          />
        </div>
      </div>

      {/* Transaction List */}
      {transactions.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <CreditCard className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No transactions found</p>
        </div>
      ) : (
        <div className="space-y-2">
          {transactions.map((tx: any, i: number) => {
            const config = typeConfig[tx.type] || typeConfig.payment;
            const TypeIcon = config.icon;
            return (
              <motion.div
                key={tx.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.02 }}
                className="bg-card rounded-xl border border-border/50 p-4 flex items-center gap-4"
              >
                <div className={`p-2 rounded-lg ${config.bg} shrink-0`}>
                  <TypeIcon className={`w-4 h-4 ${config.color}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-xs font-mono text-muted-foreground">{tx.id}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${config.bg} ${config.color}`}>
                      {tx.type}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-muted text-muted-foreground">
                      {tx.status}
                    </span>
                  </div>
                  <p className="text-sm text-foreground truncate">{tx.description}</p>
                  {(tx.tenant || tx.property) && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {tx.tenant && <span>{tx.tenant}</span>}
                      {tx.tenant && tx.property && <span> &middot; </span>}
                      {tx.property && <span>{tx.property}</span>}
                    </p>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <span className="text-base font-bold text-foreground block">
                    {"\u20A6"}{tx.amount?.toLocaleString()}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {tx.date
                      ? new Date(tx.date).toLocaleDateString("en-NG", { month: "short", day: "numeric", year: "numeric" })
                      : "N/A"}
                  </span>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex justify-center items-center gap-4 pt-2">
          <button
            onClick={() => setPage(Math.max(1, page - 1))}
            disabled={page === 1}
            className="p-2 rounded-lg hover:bg-muted disabled:opacity-40 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="text-sm text-muted-foreground">
            Page {page} of {pagination.totalPages}
          </span>
          <button
            onClick={() => setPage(Math.min(pagination.totalPages, page + 1))}
            disabled={page === pagination.totalPages}
            className="p-2 rounded-lg hover:bg-muted disabled:opacity-40 transition-colors"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};

const AdminTransactionsPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "FinanceAdmin"]}>
    <AdminTransactionsPage />
  </RequireAdminTier>
);

export default AdminTransactionsPageGuarded;
