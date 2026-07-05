"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import AdminExportButton from "@/components/AdminExportButton";
import { useGetAuditLogQuery } from "@/state/api";
import { useState } from "react";
import { ScanEye } from "lucide-react";

const AdminAuditPage = () => {
  const [filters, setFilters] = useState<{ entityType?: string; action?: string; actorId?: string }>({});
  const { data, isLoading, isFetching } = useGetAuditLogQuery({ ...filters, limit: 200 });

  const rows: any[] = Array.isArray(data) ? data : data?.rows ?? [];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <ScanEye className="w-6 h-6" /> Audit Log
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Tamper-evident chain of every admin and system action. Reading this log is itself recorded.
          </p>
        </div>
        <AdminExportButton
          endpoint="admin/audit-log/export?format=csv"
          filename="havyn-audit-log.csv"
          withDateRange
          rangeParams={{ start: "from", end: "to" }}
        />
      </div>

      <div className="bg-card border border-border/50 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          placeholder="Entity type (e.g. Refund)"
          value={filters.entityType ?? ""}
          onChange={(e) => setFilters((f) => ({ ...f, entityType: e.target.value || undefined }))}
          className="px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
        />
        <input
          placeholder="Action contains (e.g. refund.)"
          value={filters.action ?? ""}
          onChange={(e) => setFilters((f) => ({ ...f, action: e.target.value || undefined }))}
          className="px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
        />
        <input
          placeholder="Actor cognitoId"
          value={filters.actorId ?? ""}
          onChange={(e) => setFilters((f) => ({ ...f, actorId: e.target.value || undefined }))}
          className="px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
        />
      </div>

      {isLoading ? (
        <div className="py-12 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="bg-card border border-border/50 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3 font-medium whitespace-nowrap">Time</th>
                  <th className="text-left px-4 py-3 font-medium">Actor</th>
                  <th className="text-left px-4 py-3 font-medium">Action</th>
                  <th className="text-left px-4 py-3 font-medium">Entity</th>
                  <th className="text-left px-4 py-3 font-medium">IP</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-border/50">
                    <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">{new Date(r.eventTime).toLocaleString()}</td>
                    <td className="px-4 py-3 text-foreground">
                      <span className="text-xs font-medium text-muted-foreground">{r.actorType}</span>
                      <div className="text-xs">{r.actorId ?? "—"}</div>
                    </td>
                    <td className="px-4 py-3 text-foreground font-mono text-xs">{r.action}</td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">{r.entityType}/{r.entityId}</td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">{r.actorIp ?? "—"}</td>
                  </tr>
                ))}
                {rows.length === 0 && !isFetching && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">No audit entries match.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

const AdminAuditPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "FinanceAdmin"]}>
    <AdminAuditPage />
  </RequireAdminTier>
);

export default AdminAuditPageGuarded;
