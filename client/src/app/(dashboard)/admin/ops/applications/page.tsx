"use client";

import { useState } from "react";
import { useGetOpsApplicationsQuery, useUpdateApplicationStatusMutation } from "@/state/api";
import { Button } from "@/components/ui/button";
import { Building, User, Mail, Phone, Gauge, CheckCircle, XCircle, Loader2 } from "lucide-react";
import { OpsToolbar, OpsPagination, OpsLoading, OpsEmpty, Badge, fmtNaira, AgingBadge } from "@/components/ops/primitives";
import { toast } from "sonner";

const STATUS_OPTIONS = [
  { value: "Pending", label: "Pending" },
  { value: "Approved", label: "Approved" },
  { value: "Denied", label: "Denied" },
  { value: "", label: "All statuses" },
];

export default function OpsApplicationsPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("Pending");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { data, isFetching } = useGetOpsApplicationsQuery({ q, status: status || undefined, page, pageSize });
  const [updateStatus] = useUpdateApplicationStatusMutation();
  const [actingId, setActingId] = useState<number | null>(null);

  const onSearch = (v: string) => { setQ(v); setPage(1); };
  const onStatus = (v: string) => { setStatus(v); setPage(1); };

  const decide = async (id: number, decision: "Approved" | "Denied") => {
    setActingId(id);
    try {
      let rejectionReason: string | undefined;
      if (decision === "Denied") rejectionReason = window.prompt("Reason for denial (shared with applicant):") || "Not approved";
      await updateStatus({ id, status: decision, rejectionReason }).unwrap();
      toast.success(`Application ${decision.toLowerCase()}`);
    } catch (e: any) {
      toast.error(e?.data?.message || "Action failed");
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <OpsToolbar q={q} onQ={onSearch} status={status} onStatus={onStatus}
        statusOptions={STATUS_OPTIONS} placeholder="Search applicant, email or property…" />

      {isFetching && !data ? (
        <OpsLoading />
      ) : !data || data.data.length === 0 ? (
        <OpsEmpty icon={CheckCircle} label="No applications match your filters." />
      ) : (
        <div className="space-y-2.5">
          {data.data.map((app: any) => {
            const c = app.tenantConcurrency;
            return (
              <div key={app.id} className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Building className="w-4 h-4 text-muted-foreground shrink-0" />
                      <p className="font-semibold text-foreground truncate">{app.property?.name}</p>
                      <Badge tone={app.status === "Approved" ? "green" : app.status === "Denied" ? "rose" : "amber"}>{app.status}</Badge>
                      {app.status === "Pending" && <AgingBadge since={app.applicationDate} warnH={24} breachH={48} />}
                      {app.tenant?.rentScore != null && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-muted text-foreground">
                          <Gauge className="w-3 h-3" /> Score {app.tenant.rentScore}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1"><User className="w-3.5 h-3.5" />{app.name || app.tenant?.name}</span>
                      <span className="flex items-center gap-1"><Mail className="w-3.5 h-3.5" />{app.email || app.tenant?.email}</span>
                      <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{app.phoneNumber || app.tenant?.phoneNumber}</span>
                    </div>
                    {c && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground pt-1">
                        <span>{c.activeLeaseCount} active lease{c.activeLeaseCount === 1 ? "" : "s"}</span>
                        <span>Existing: {fmtNaira(c.existingMonthlyCommitment)}/mo</span>
                        {c.rentBurdenPct != null && <span>Rent burden: {c.rentBurdenPct}%</span>}
                        {c.concurrencyFlag && <Badge tone="amber">High concurrency</Badge>}
                        {c.affordabilityFlag && <Badge tone="rose">Rent burden high</Badge>}
                      </div>
                    )}
                  </div>

                  {app.status === "Pending" && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Button onClick={() => decide(app.id, "Denied")} disabled={actingId === app.id}
                        variant="outline" className="rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50">
                        <XCircle className="w-4 h-4 mr-1.5" /> Deny
                      </Button>
                      <Button onClick={() => decide(app.id, "Approved")} disabled={actingId === app.id}
                        className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700">
                        {actingId === app.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle className="w-4 h-4 mr-1.5" /> Approve</>}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <OpsPagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />
        </div>
      )}
    </div>
  );
}
