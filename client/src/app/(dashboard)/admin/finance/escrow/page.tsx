"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import AdminExportButton from "@/components/AdminExportButton";
import {
  useGetAdminEscrowHoldsQuery,
  useReleaseDepositMutation,
} from "@/state/api";
import Header from "@/components/Header";
import { motion } from "framer-motion";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Shield,
  Clock,
  CheckCircle,
  ArrowLeft,
  ArrowRight,
  Home,
  User,
} from "lucide-react";
import Link from "next/link";

const statusConfig: Record<string, { bg: string; text: string; icon: any }> = {
  Held: { bg: "bg-amber-50 dark:bg-amber-950/30", text: "text-amber-700 dark:text-amber-400", icon: Clock },
  Released: { bg: "bg-emerald-50 dark:bg-emerald-950/30", text: "text-emerald-700 dark:text-emerald-400", icon: CheckCircle },
  PartiallyReleased: { bg: "bg-blue-50 dark:bg-blue-950/30", text: "text-blue-700 dark:text-blue-400", icon: Shield },
  Forfeited: { bg: "bg-rose-50 dark:bg-rose-950/30", text: "text-rose-700 dark:text-rose-400", icon: Shield },
};

const AdminEscrowPage = () => {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [releaseId, setReleaseId] = useState<number | null>(null);
  const [deductionAmount, setDeductionAmount] = useState("");
  const [deductionReason, setDeductionReason] = useState("");

  const { data, isLoading } = useGetAdminEscrowHoldsQuery({
    page,
    status: statusFilter || undefined,
  });

  const [releaseDeposit, { isLoading: releasing }] = useReleaseDepositMutation();

  const holds = data?.holds || [];
  const pagination = data?.pagination || { total: 0, page: 1, totalPages: 1 };

  const handleRelease = async (id: number) => {
    await releaseDeposit({
      id,
      deductionAmount: deductionAmount ? Number(deductionAmount) : undefined,
      deductionReason: deductionReason || undefined,
    });
    setReleaseId(null);
    setDeductionAmount("");
    setDeductionReason("");
  };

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
          title="Escrow Management"
          subTitle={`${pagination.total} escrow holds`}
          action={
            <div className="flex flex-wrap gap-2">
              <AdminExportButton
                endpoint="admin/financial/escrow/export"
                filename="havyn-escrow.csv"
                label="Export escrow"
              />
              <AdminExportButton
                endpoint="admin/financial/deposit-claims/export"
                filename="havyn-deposit-claims.csv"
                label="Export claims"
              />
            </div>
          }
        />
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {["", "Held", "Released", "PartiallyReleased", "Forfeited"].map((s) => (
          <button
            key={s}
            onClick={() => { setStatusFilter(s); setPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              statusFilter === s
                ? "bg-primary-700 text-white"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
          >
            {s === "" ? "All" : s === "PartiallyReleased" ? "Partial" : s}
          </button>
        ))}
      </div>

      {/* Escrow List */}
      {holds.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <Shield className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No escrow holds found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {holds.map((hold: any, i: number) => {
            const config = statusConfig[hold.status] || statusConfig.Held;
            const StatusIcon = config.icon;
            const isExpandedRelease = releaseId === hold.id;

            return (
              <motion.div
                key={hold.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="bg-card rounded-2xl border border-border/50 overflow-hidden"
              >
                <div className="p-5">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <Home className="w-4 h-4 text-muted-foreground" />
                        <h3 className="font-semibold text-foreground truncate">
                          {hold.lease?.property?.name || "N/A"}
                        </h3>
                      </div>
                      <div className="flex flex-wrap gap-3 text-sm text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <User className="w-3.5 h-3.5" />
                          {hold.lease?.tenant?.name || hold.tenantCognitoId}
                        </span>
                        <span className="capitalize">{hold.type}</span>
                        <span>
                          {new Date(hold.createdAt).toLocaleDateString("en-NG", {
                            year: "numeric", month: "short", day: "numeric",
                          })}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <span className="text-lg font-bold text-foreground block">
                          {"\u20A6"}{hold.amount?.toLocaleString()}
                        </span>
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${config.bg} ${config.text}`}>
                          <StatusIcon className="w-3 h-3" />
                          {hold.status}
                        </span>
                      </div>
                      {hold.status === "Held" && (
                        <Button
                          size="sm"
                          onClick={() => setReleaseId(isExpandedRelease ? null : hold.id)}
                          className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
                        >
                          Release
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Release Form */}
                {isExpandedRelease && (
                  <div className="border-t border-border/50 p-5 bg-muted/30 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-muted-foreground mb-1">Deduction Amount (optional)</label>
                        <input
                          type="number"
                          value={deductionAmount}
                          onChange={(e) => setDeductionAmount(e.target.value)}
                          placeholder="0"
                          className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-muted-foreground mb-1">Deduction Reason (optional)</label>
                        <input
                          type="text"
                          value={deductionReason}
                          onChange={(e) => setDeductionReason(e.target.value)}
                          placeholder="e.g. Damage repair"
                          className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm"
                        />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleRelease(hold.id)}
                        disabled={releasing}
                        className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
                      >
                        {releasing ? "Processing..." : deductionAmount ? "Release with Deduction" : "Release Full Amount"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { setReleaseId(null); setDeductionAmount(""); setDeductionReason(""); }}
                        className="rounded-xl"
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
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

const AdminEscrowPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "FinanceAdmin"]}>
    <AdminEscrowPage />
  </RequireAdminTier>
);

export default AdminEscrowPageGuarded;
