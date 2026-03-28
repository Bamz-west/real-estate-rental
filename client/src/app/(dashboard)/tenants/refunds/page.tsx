"use client";

import { useGetMyRefundsQuery } from "@/state/api";
import Header from "@/components/Header";
import { motion } from "framer-motion";
import { RotateCcw, Clock, CheckCircle, XCircle, Loader2, Home } from "lucide-react";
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

const TenantRefundsPage = () => {
  const { data: refunds = [], isLoading } = useGetMyRefundsQuery();
  const [filter, setFilter] = useState("all");

  const filtered = filter === "all" ? refunds : refunds.filter((r: any) => r.status === filter);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <Header title="Refunds" subTitle="Track your refund requests and history" />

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
            {s !== "all" && (
              <span className="ml-1.5 opacity-70">
                ({refunds.filter((r: any) => r.status === s).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Refund List */}
      {filtered.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <RotateCcw className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">
            {filter === "all" ? "No refund requests yet" : `No ${filter.toLowerCase()} refunds`}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((refund: any, i: number) => {
            const config = statusConfig[refund.status] || statusConfig.Pending;
            const StatusIcon = config.icon;
            const propertyName =
              refund.lease?.property?.name || refund.booking?.property?.name || "N/A";

            return (
              <motion.div
                key={refund.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="bg-card rounded-2xl border border-border/50 shadow-sm p-5"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Home className="w-4 h-4 text-muted-foreground" />
                      <h3 className="font-semibold text-foreground truncate">{propertyName}</h3>
                    </div>

                    <div className="flex flex-wrap gap-3 text-sm text-muted-foreground mt-2">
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

                    {refund.processedAt && (
                      <p className="text-xs text-muted-foreground mt-1">
                        Processed: {new Date(refund.processedAt).toLocaleDateString("en-NG", { year: "numeric", month: "short", day: "numeric" })}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <span className="text-lg font-bold text-foreground">
                      {"\u20A6"}{refund.amount?.toLocaleString()}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${config.bg} ${config.text}`}>
                      <StatusIcon className={`w-3 h-3 ${refund.status === "Processing" ? "animate-spin" : ""}`} />
                      {refund.status}
                    </span>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default TenantRefundsPage;
