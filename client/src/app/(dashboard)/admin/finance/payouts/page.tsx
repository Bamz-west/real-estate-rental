"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import AdminExportButton from "@/components/AdminExportButton";
import {
  useGetAllPayoutsQuery,
  useRetryPayoutMutation,
  useBulkTriggerPayoutsMutation,
  useTriggerPayoutMutation,
} from "@/state/api";
import Header from "@/components/Header";
import { motion } from "framer-motion";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Clock,
  CheckCircle,
  XCircle,
  Send,
  RotateCcw,
  Zap,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
} from "lucide-react";
import Link from "next/link";

const statusConfig: Record<string, { bg: string; text: string; icon: any }> = {
  Pending: { bg: "bg-amber-50 dark:bg-amber-950/30", text: "text-amber-700 dark:text-amber-400", icon: Clock },
  Sent: { bg: "bg-blue-50 dark:bg-blue-950/30", text: "text-blue-700 dark:text-blue-400", icon: Send },
  Completed: { bg: "bg-emerald-50 dark:bg-emerald-950/30", text: "text-emerald-700 dark:text-emerald-400", icon: CheckCircle },
  Failed: { bg: "bg-rose-50 dark:bg-rose-950/30", text: "text-rose-700 dark:text-rose-400", icon: XCircle },
  Reversed: { bg: "bg-orange-50 dark:bg-orange-950/30", text: "text-orange-700 dark:text-orange-400", icon: AlertTriangle },
};

const AdminPayoutsPage = () => {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [recipientType, setRecipientType] = useState("");
  const [feeType, setFeeType] = useState("");

  const { data, isLoading, refetch } = useGetAllPayoutsQuery({
    page,
    status: status || undefined,
    recipientType: recipientType || undefined,
    feeType: feeType || undefined,
  });

  const [retryPayout, { isLoading: retrying }] = useRetryPayoutMutation();
  const [triggerPayout, { isLoading: triggering }] = useTriggerPayoutMutation();
  const [bulkTrigger, { isLoading: bulkTriggering }] = useBulkTriggerPayoutsMutation();
  const [actionId, setActionId] = useState<number | null>(null);

  const payouts = data?.payouts || [];
  const pagination = data?.pagination || { total: 0, page: 1, totalPages: 1 };
  const summary = data?.summary || {};

  const handleRetry = async (id: number) => {
    setActionId(id);
    await retryPayout(id);
    setActionId(null);
    // Refetch even on failure: RTK Query skips tag invalidation when a mutation
    // errors, which would otherwise leave a stale row in this list.
    refetch();
  };

  const handleTrigger = async (id: number) => {
    setActionId(id);
    await triggerPayout(id);
    setActionId(null);
    // A 400 "Payout is not in Pending status" means our cached row was stale
    // (already Sent/Failed elsewhere). Always re-sync so the action buttons
    // reflect the true server state instead of offering a no-op trigger again.
    refetch();
  };

  const handleBulkTrigger = async () => {
    await bulkTrigger({});
    refetch();
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/admin/finance" className="p-1.5 hover:bg-muted rounded-lg transition-colors">
          <ArrowLeft className="w-5 h-5 text-muted-foreground" />
        </Link>
        <Header
          title="Payout Management"
          subTitle={`${pagination.total} total payouts`}
          action={
            <AdminExportButton
              endpoint="admin/financial/payouts/export"
              filename="havyn-payouts.csv"
              withDateRange
            />
          }
        />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {Object.entries(statusConfig).map(([s, config]) => {
          const StatusIcon = config.icon;
          const count = summary[s]?.count || 0;
          const amount = summary[s]?.amount || 0;
          return (
            <button
              key={s}
              onClick={() => setStatus(status === s ? "" : s)}
              className={`p-3 rounded-xl border transition-colors text-left ${
                status === s
                  ? "border-primary-500 bg-primary-50 dark:bg-primary-950/20"
                  : "border-border/50 bg-card hover:border-border"
              }`}
            >
              <div className="flex items-center gap-2 mb-1">
                <StatusIcon className={`w-4 h-4 ${config.text}`} />
                <span className="text-xs font-medium text-muted-foreground">{s}</span>
              </div>
              <p className="text-lg font-bold text-foreground">{count}</p>
              <p className="text-xs text-muted-foreground">{"\u20A6"}{amount.toLocaleString()}</p>
            </button>
          );
        })}
      </div>

      {/* Filters & Bulk Action */}
      <div className="flex flex-wrap gap-3 items-center">
        <select
          value={recipientType}
          onChange={(e) => { setRecipientType(e.target.value); setPage(1); }}
          className="px-3 py-1.5 rounded-lg border border-border bg-card text-sm"
        >
          <option value="">All Recipients</option>
          <option value="havyn">Havyn</option>
          <option value="agent">Agent</option>
          <option value="landlord">Landlord</option>
        </select>

        <select
          value={feeType}
          onChange={(e) => { setFeeType(e.target.value); setPage(1); }}
          className="px-3 py-1.5 rounded-lg border border-border bg-card text-sm"
        >
          <option value="">All Fee Types</option>
          <option value="rent">Rent</option>
          <option value="agency">Agency</option>
          <option value="legal">Legal</option>
          <option value="service">Service</option>
        </select>

        <div className="ml-auto">
          <Button
            onClick={handleBulkTrigger}
            disabled={bulkTriggering}
            className="bg-primary-700 text-white rounded-xl hover:bg-primary-800"
            size="sm"
          >
            <Zap className="w-3.5 h-3.5 mr-1.5" />
            {bulkTriggering ? "Processing..." : "Trigger All Pending"}
          </Button>
        </div>
      </div>

      {/* Payout List */}
      {payouts.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <CheckCircle className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No payouts match your filters</p>
        </div>
      ) : (
        <div className="space-y-3">
          {payouts.map((payout: any, i: number) => {
            const config = statusConfig[payout.status] || statusConfig.Pending;
            const StatusIcon = config.icon;
            return (
              <motion.div
                key={payout.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
                className="bg-card rounded-2xl border border-border/50 p-5"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-mono text-muted-foreground">#{payout.id}</span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium ${config.bg} ${config.text}`}>
                        <StatusIcon className="w-3 h-3" />
                        {payout.status}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-muted text-xs font-medium text-muted-foreground capitalize">
                        {payout.recipientType}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-muted text-xs font-medium text-muted-foreground capitalize">
                        {payout.feeType}
                      </span>
                      {payout.recipientHasAccount === false && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 text-xs font-medium">
                          <AlertTriangle className="w-3 h-3" />
                          No bank account
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {payout.payment?.lease?.property?.name || payout.moveInInvoice?.application?.property?.name || "N/A"}
                      {payout.recipientCognitoId !== "HAVYN_PLATFORM" && (
                        <span className="ml-2 text-xs">
                          &rarr; {payout.recipientCognitoId.slice(0, 12)}...
                        </span>
                      )}
                    </p>
                    {payout.failureReason && (
                      <p className="text-xs text-rose-600 mt-1">{payout.failureReason}</p>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      {new Date(payout.createdAt).toLocaleDateString("en-NG", { year: "numeric", month: "short", day: "numeric" })}
                      {payout.paystackTransferRef && (
                        <span className="ml-2 font-mono">{payout.paystackTransferRef}</span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-lg font-bold text-foreground">
                      {"\u20A6"}{payout.amount?.toLocaleString()}
                    </span>
                    {payout.status === "Pending" && (
                      <Button
                        size="sm"
                        onClick={() => handleTrigger(payout.id)}
                        disabled={(actionId === payout.id && triggering) || payout.recipientHasAccount === false}
                        title={payout.recipientHasAccount === false ? "Recipient has no bank account — payout will be held until they add one" : undefined}
                        className="bg-blue-600 text-white rounded-xl hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Send className="w-3.5 h-3.5 mr-1" />
                        Trigger
                      </Button>
                    )}
                    {payout.status === "Failed" && (
                      <Button
                        size="sm"
                        onClick={() => handleRetry(payout.id)}
                        disabled={actionId === payout.id && retrying}
                        className="bg-amber-600 text-white rounded-xl hover:bg-amber-700"
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1" />
                        Retry
                      </Button>
                    )}
                  </div>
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

const AdminPayoutsPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "FinanceAdmin"]}>
    <AdminPayoutsPage />
  </RequireAdminTier>
);

export default AdminPayoutsPageGuarded;
