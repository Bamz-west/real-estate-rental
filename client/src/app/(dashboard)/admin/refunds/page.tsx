"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import AdminExportButton from "@/components/AdminExportButton";

import {
  useGetAdminRefundsQuery,
  useReviewRefundMutation,
  useProcessRefundMutation,
} from "@/state/api";
import Header from "@/components/Header";
import { motion } from "framer-motion";
import {
  RotateCcw,
  Clock,
  CheckCircle,
  XCircle,
  Loader2,
  Home,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useState } from "react";

const statusConfig: Record<string, { bg: string; text: string; icon: any }> = {
  Pending: { bg: "bg-amber-50 dark:bg-amber-950/30", text: "text-amber-700 dark:text-amber-400", icon: Clock },
  Approved: { bg: "bg-blue-50 dark:bg-blue-950/30", text: "text-blue-700 dark:text-blue-400", icon: CheckCircle },
  Processing: { bg: "bg-indigo-50 dark:bg-indigo-950/30", text: "text-indigo-700 dark:text-indigo-400", icon: Loader2 },
  Completed: { bg: "bg-emerald-50 dark:bg-emerald-950/30", text: "text-emerald-700 dark:text-emerald-400", icon: CheckCircle },
  Rejected: { bg: "bg-rose-50 dark:bg-rose-950/30", text: "text-rose-700 dark:text-rose-400", icon: XCircle },
};

const reasonLabels: Record<string, string> = {
  Cancellation: "Booking Cancellation",
  DepositReturn: "Security Deposit Return",
  Overpayment: "Overpayment",
  Dispute: "Dispute",
};

const AdminRefundsPage = () => {
  const [filter, setFilter] = useState("all");
  const { data: refunds = [], isLoading } = useGetAdminRefundsQuery(
    filter === "all" ? {} : { status: filter }
  );
  const [reviewRefund] = useReviewRefundMutation();
  const [processRefund] = useProcessRefundMutation();

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [reviewNotes, setReviewNotes] = useState("");
  const [adjustedAmount, setAdjustedAmount] = useState<string>("");
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  const handleReview = async (id: number, action: "approve" | "reject") => {
    setActionLoading(id);
    await reviewRefund({
      id,
      action,
      notes: reviewNotes || undefined,
      adjustedAmount: adjustedAmount ? Number(adjustedAmount) : undefined,
    });
    setExpandedId(null);
    setReviewNotes("");
    setAdjustedAmount("");
    setActionLoading(null);
  };

  const handleProcess = async (id: number) => {
    setActionLoading(id);
    await processRefund({ id });
    setActionLoading(null);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  const pendingCount = refunds.filter((r: any) => r.status === "Pending").length;
  const approvedCount = refunds.filter((r: any) => r.status === "Approved").length;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <Header
        title="Refund Management"
        subTitle={`${pendingCount} pending, ${approvedCount} awaiting processing`}
        action={
          <AdminExportButton
            endpoint="admin/financial/refunds/export"
            filename="havyn-refunds.csv"
            withDateRange
          />
        }
      />

      {/* Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {["all", "Pending", "Approved", "Processing", "Completed", "Rejected"].map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              filter === s
                ? "bg-primary-700 text-white"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
          >
            {s === "all" ? "All" : s}
          </button>
        ))}
      </div>

      {/* Refund List */}
      {refunds.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <RotateCcw className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No refund requests</p>
        </div>
      ) : (
        <div className="space-y-3">
          {refunds.map((refund: any, i: number) => {
            const config = statusConfig[refund.status] || statusConfig.Pending;
            const StatusIcon = config.icon;
            const propertyName =
              refund.lease?.property?.name || refund.booking?.property?.name || "N/A";
            const isExpanded = expandedId === refund.id;

            return (
              <motion.div
                key={refund.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden"
              >
                <div className="p-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <Home className="w-4 h-4 text-muted-foreground" />
                        <h3 className="font-semibold text-foreground truncate">{propertyName}</h3>
                      </div>

                      <div className="flex flex-wrap gap-3 text-sm text-muted-foreground mt-1">
                        <span>Tenant: {refund.tenantCognitoId}</span>
                        <span>{reasonLabels[refund.reason] || refund.reason}</span>
                        <span>
                          {new Date(refund.createdAt).toLocaleDateString("en-NG", {
                            year: "numeric",
                            month: "short",
                            day: "numeric",
                          })}
                        </span>
                      </div>

                      {refund.notes && (
                        <p className="text-sm text-muted-foreground mt-2 italic">
                          &ldquo;{refund.notes}&rdquo;
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="text-lg font-bold text-foreground block">
                          {"\u20A6"}{refund.amount?.toLocaleString()}
                        </span>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${config.bg} ${config.text}`}>
                          <StatusIcon className={`w-3 h-3 ${refund.status === "Processing" ? "animate-spin" : ""}`} />
                          {refund.status}
                        </span>
                      </div>

                      {refund.status === "Pending" && (
                        <button
                          onClick={() => setExpandedId(isExpanded ? null : refund.id)}
                          className="p-1.5 hover:bg-muted rounded-lg transition-colors"
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      )}

                      {refund.status === "Approved" && (
                        <Button
                          size="sm"
                          className="bg-indigo-600 text-white rounded-xl hover:bg-indigo-700"
                          onClick={() => handleProcess(refund.id)}
                          disabled={actionLoading === refund.id}
                        >
                          {actionLoading === refund.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            "Process"
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Review Panel */}
                {isExpanded && refund.status === "Pending" && (
                  <div className="border-t border-border/50 bg-muted/30 p-5 space-y-3">
                    <div>
                      <label className="text-sm font-medium text-foreground mb-1 block">
                        Adjusted Amount (leave blank to keep {"\u20A6"}{refund.amount?.toLocaleString()})
                      </label>
                      <input
                        type="number"
                        value={adjustedAmount}
                        onChange={(e) => setAdjustedAmount(e.target.value)}
                        placeholder={String(refund.amount)}
                        className="w-full max-w-xs border border-border/50 rounded-xl p-2.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-primary-300"
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium text-foreground mb-1 block">Notes</label>
                      <textarea
                        className="w-full border border-border/50 rounded-xl p-2.5 text-sm resize-none bg-background focus:outline-none focus:ring-2 focus:ring-primary-300"
                        rows={2}
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        placeholder="Optional review notes..."
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
                        onClick={() => handleReview(refund.id, "approve")}
                        disabled={actionLoading === refund.id}
                      >
                        {actionLoading === refund.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4 mr-1.5" />}
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50"
                        onClick={() => handleReview(refund.id, "reject")}
                        disabled={actionLoading === refund.id}
                      >
                        <XCircle className="w-4 h-4 mr-1.5" /> Reject
                      </Button>
                    </div>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const AdminRefundsPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "FinanceAdmin"]}>
    <AdminRefundsPage />
  </RequireAdminTier>
);

export default AdminRefundsPageGuarded;
