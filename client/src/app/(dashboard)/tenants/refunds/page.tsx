"use client";

import {
  useGetMyRefundsQuery,
  useRequestRefundMutation,
  useGetTenantLeasesQuery,
  useGetMyBookingsQuery,
} from "@/state/api";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { motion } from "framer-motion";
import { RotateCcw, Clock, CheckCircle, XCircle, Loader2, Home, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";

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
  const [showRequest, setShowRequest] = useState(false);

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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <Header title="Refunds" subTitle="Track your refund requests and history" />
        <Button
          onClick={() => setShowRequest(true)}
          className="bg-primary-700 text-white rounded-xl hover:bg-primary-800 self-start sm:self-auto"
          size="sm"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Request a refund
        </Button>
      </div>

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
          {filter === "all" && (
            <button
              onClick={() => setShowRequest(true)}
              className="text-primary-700 text-sm font-medium mt-2 hover:underline"
            >
              Request a refund
            </button>
          )}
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
                      {"₦"}{refund.amount?.toLocaleString()}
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

      {showRequest && <RequestRefundModal onClose={() => setShowRequest(false)} />}
    </div>
  );
};

// ─── Request Refund Modal ───────────────────────────────────
type RefundKind = "booking" | "lease";

const RequestRefundModal = ({ onClose }: { onClose: () => void }) => {
  const [requestRefund, { isLoading: submitting }] = useRequestRefundMutation();
  const { data: leases = [], isLoading: leasesLoading } = useGetTenantLeasesQuery();
  const { data: bookings = [], isLoading: bookingsLoading } = useGetMyBookingsQuery({});

  const [kind, setKind] = useState<RefundKind>("booking");
  const [selectedId, setSelectedId] = useState<string>("");
  const [notes, setNotes] = useState("");

  // Bookings still upcoming and not already cancelled — eligible to cancel.
  const eligibleBookings = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return (bookings || []).filter((b: any) => {
      const status = (b.status || "").toLowerCase();
      const checkIn = b.checkIn ? new Date(b.checkIn) : null;
      return status !== "cancelled" && status !== "refunded" && (!checkIn || checkIn >= today);
    });
  }, [bookings]);

  // Leases carrying a deposit — eligible for a deposit-return request.
  const eligibleLeases = useMemo(
    () => (leases || []).filter((l: any) => (l.deposit ?? 0) > 0),
    [leases]
  );

  const options = kind === "booking" ? eligibleBookings : eligibleLeases;
  const loadingOptions = kind === "booking" ? bookingsLoading : leasesLoading;

  const switchKind = (k: RefundKind) => {
    setKind(k);
    setSelectedId("");
  };

  const handleSubmit = async () => {
    if (!selectedId) return;
    const body: any = { notes: notes.trim() || undefined };
    if (kind === "booking") {
      body.bookingId = Number(selectedId);
      body.reason = "Cancellation";
    } else {
      body.leaseId = Number(selectedId);
      body.reason = "DepositReturn";
    }
    try {
      await requestRefund(body).unwrap();
      onClose();
    } catch {
      // withToast on the mutation surfaces the error (e.g. duplicate request).
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div
        className="bg-card rounded-2xl border border-border/50 shadow-xl w-full max-w-md p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Request a refund</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              We&apos;ll review your request and process eligible refunds to your payment method.
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded-lg transition-colors">
            <X className="w-5 h-5 text-muted-foreground" />
          </button>
        </div>

        {/* Refund type */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => switchKind("booking")}
            className={`px-3 py-2 rounded-xl border text-sm font-medium transition-colors ${
              kind === "booking"
                ? "border-primary-500 bg-primary-50 dark:bg-primary-950/20 text-primary-700 dark:text-primary-300"
                : "border-border bg-card text-muted-foreground hover:border-border"
            }`}
          >
            Booking cancellation
          </button>
          <button
            onClick={() => switchKind("lease")}
            className={`px-3 py-2 rounded-xl border text-sm font-medium transition-colors ${
              kind === "lease"
                ? "border-primary-500 bg-primary-50 dark:bg-primary-950/20 text-primary-700 dark:text-primary-300"
                : "border-border bg-card text-muted-foreground hover:border-border"
            }`}
          >
            Deposit return
          </button>
        </div>

        {/* Entity picker */}
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">
            {kind === "booking" ? "Select a booking" : "Select a lease"}
          </label>
          {loadingOptions ? (
            <div className="text-sm text-muted-foreground py-2">Loading…</div>
          ) : options.length === 0 ? (
            <div className="text-sm text-muted-foreground rounded-lg border border-border/50 bg-muted/30 px-3 py-3">
              {kind === "booking"
                ? "You have no upcoming bookings eligible for cancellation."
                : "You have no leases with a refundable deposit."}
            </div>
          ) : (
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full h-11 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus:outline-none focus:border-ring focus:ring-2 focus:ring-ring/20"
            >
              <option value="">Choose…</option>
              {kind === "booking"
                ? options.map((b: any) => (
                    <option key={b.id} value={b.id}>
                      {b.property?.name || `Booking #${b.id}`}
                      {b.checkIn ? ` — ${new Date(b.checkIn).toLocaleDateString("en-NG", { month: "short", day: "numeric", year: "numeric" })}` : ""}
                    </option>
                  ))
                : options.map((l: any) => (
                    <option key={l.id} value={l.id}>
                      {l.property?.name || `Lease #${l.id}`}
                      {l.deposit ? ` — deposit ₦${l.deposit.toLocaleString()}` : ""}
                    </option>
                  ))}
            </select>
          )}
          {kind === "booking" && (
            <p className="text-xs text-muted-foreground">
              The refundable amount is determined by the property&apos;s cancellation policy.
            </p>
          )}
        </div>

        {/* Notes */}
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-foreground">Notes (optional)</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
            placeholder="Add any context for the reviewer…"
            className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-ring focus:ring-2 focus:ring-ring/20 resize-none"
          />
        </div>

        <div className="flex gap-2 justify-end pt-1">
          <Button variant="outline" onClick={onClose} className="rounded-xl" size="sm">
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting || !selectedId}
            className="bg-primary-700 text-white rounded-xl hover:bg-primary-800 disabled:opacity-50"
            size="sm"
          >
            {submitting ? "Submitting…" : "Submit request"}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default TenantRefundsPage;
