"use client";

import RequireAdminTier from "@/components/RequireAdminTier";

import {
  useGetAdminReportsQuery,
  useResolveReportMutationMutation,
} from "@/state/api";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CheckCircle, XCircle, AlertTriangle, Clock, Shield, Flag } from "lucide-react";
import { motion } from "framer-motion";

const categoryLabels: Record<string, string> = {
  FakeListing: "Fake Listing",
  ScamAgent: "Scam Agent",
  WrongInformation: "Wrong Information",
  Harassment: "Harassment",
  PriceManipulation: "Price Manipulation",
  Other: "Other",
};

const categoryIcons: Record<string, { icon: any; color: string }> = {
  FakeListing: { icon: AlertTriangle, color: "text-rose-600 bg-rose-50" },
  ScamAgent: { icon: Shield, color: "text-orange-600 bg-orange-50" },
  WrongInformation: { icon: Flag, color: "text-amber-600 bg-amber-50" },
  Harassment: { icon: AlertTriangle, color: "text-red-600 bg-red-50" },
  PriceManipulation: { icon: AlertTriangle, color: "text-violet-600 bg-violet-50" },
  Other: { icon: Flag, color: "text-muted-foreground bg-muted" },
};

const statusConfig: Record<string, { bg: string; text: string; dot: string }> = {
  Open: { bg: "bg-rose-50", text: "text-rose-700", dot: "bg-rose-500" },
  Investigating: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
  Resolved: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  Dismissed: { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
};

const tabs = ["all", "Open", "Investigating", "Resolved", "Dismissed"];

const AdminReports = () => {
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useGetAdminReportsQuery({ status: statusFilter, page });
  const [resolveReport] = useResolveReportMutationMutation();

  const reports = data?.reports ?? [];
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Reports & Moderation</h1>
        <p className="text-muted-foreground text-sm mt-1">Review user-submitted reports and take action</p>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => (
          <button
            key={tab}
            onClick={() => { setStatusFilter(tab); setPage(1); }}
            className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
              statusFilter === tab
                ? "bg-primary-700 text-white shadow-sm"
                : "bg-card text-muted-foreground border border-border/50 hover:bg-muted"
            }`}
          >
            {tab === "all" ? "All" : tab}
          </button>
        ))}
      </div>

      {/* Reports */}
      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report: any, i: number) => {
            const cat = categoryIcons[report.category] || categoryIcons.Other;
            const CatIcon = cat.icon;
            const status = statusConfig[report.status] || statusConfig.Open;

            return (
              <motion.div
                key={report.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className="bg-card rounded-2xl border border-border/50 shadow-sm p-6"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-start gap-3">
                    <div className={`p-2 rounded-xl ${cat.color}`}>
                      <CatIcon className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${status.bg} ${status.text}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                          {report.status}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {categoryLabels[report.category] || report.category}
                        </span>
                      </div>
                      {report.property && (
                        <p className="text-sm text-muted-foreground">
                          Property: <span className="font-medium text-foreground">{report.property.name}</span>
                          {report.property.location && ` — ${report.property.location.city}`}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <Clock className="w-3.5 h-3.5" />
                    <span className="text-xs">{new Date(report.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>

                <p className="text-foreground text-sm leading-relaxed mb-4">{report.description}</p>

                {report.resolution && (
                  <div className="bg-muted rounded-xl p-4 mb-4 border border-border/50">
                    <p className="text-xs font-semibold text-muted-foreground uppercase mb-1">Resolution</p>
                    <p className="text-sm text-foreground">{report.resolution}</p>
                  </div>
                )}

                {report.status === "Open" && (
                  <div className="flex gap-2 pt-2">
                    <Button
                      size="sm"
                      className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                      onClick={() => resolveReport({ id: report.id, resolution: "Reviewed and action taken" })}
                    >
                      <CheckCircle className="w-4 h-4 mr-1.5" />
                      Resolve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-xl"
                      onClick={() => resolveReport({ id: report.id, resolution: "Report dismissed — no action needed" })}
                    >
                      <XCircle className="w-4 h-4 mr-1.5" />
                      Dismiss
                    </Button>
                  </div>
                )}
              </motion.div>
            );
          })}

          {reports.length === 0 && (
            <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
              <AlertTriangle className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground text-sm">No reports found</p>
            </div>
          )}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">Page {page} of {totalPages}</p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg">Previous</Button>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)} className="rounded-lg">Next</Button>
          </div>
        </div>
      )}
    </div>
  );
};

const AdminReportsGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "Admin", "SupportAdmin", "SupportAgent"]}>
    <AdminReports />
  </RequireAdminTier>
);

export default AdminReportsGuarded;
