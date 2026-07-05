"use client";

import { useState } from "react";
import { useGetOpsMaintenanceQuery, useOpsUpdateMaintenanceMutation } from "@/state/api";
import { Wrench } from "lucide-react";
import { OpsToolbar, OpsPagination, OpsLoading, OpsEmpty, Badge, statusTone, AgingBadge } from "@/components/ops/primitives";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "Submitted", label: "Submitted" },
  { value: "Acknowledged", label: "Acknowledged" },
  { value: "InProgress", label: "In progress" },
  { value: "Completed", label: "Completed" },
];

const ALL_STATUSES = ["Submitted", "Acknowledged", "InProgress", "Completed", "Cancelled"];

export default function OpsMaintenancePage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { data, isFetching } = useGetOpsMaintenanceQuery({ q, status: status || undefined, page, pageSize });
  const [updateMaintenance] = useOpsUpdateMaintenanceMutation();

  const onSearch = (v: string) => { setQ(v); setPage(1); };
  const onStatus = (v: string) => { setStatus(v); setPage(1); };

  return (
    <div className="space-y-4">
      <OpsToolbar q={q} onQ={onSearch} status={status} onStatus={onStatus}
        statusOptions={STATUS_OPTIONS} placeholder="Search request, property or tenant…" />

      {isFetching && !data ? (
        <OpsLoading />
      ) : !data || data.data.length === 0 ? (
        <OpsEmpty icon={Wrench} label="No maintenance requests match your filters." />
      ) : (
        <div className="space-y-2.5">
          {data.data.map((m: any) => (
            <div key={m.id} className="bg-card rounded-2xl border border-border/50 shadow-sm p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-medium text-foreground truncate">{m.title}</p>
                  {m.priority && <Badge tone={m.priority === "High" || m.priority === "Urgent" ? "rose" : "muted"}>{m.priority}</Badge>}
                  {(m.status === "Submitted" || m.status === "Acknowledged") && (
                    <AgingBadge since={m.createdAt} warnH={24} breachH={72} />
                  )}
                </div>
                <p className="text-xs text-muted-foreground truncate">{m.property?.name} · {m.tenant?.name}</p>
                {m.photoUrls?.length > 0 && (
                  <div className="flex gap-1.5 mt-2">
                    {m.photoUrls.map((url: string, idx: number) => (
                      <a key={idx} href={url} target="_blank" rel="noopener noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={url} alt={`Issue photo ${idx + 1}`} className="w-10 h-10 object-cover rounded-lg border border-border/50 hover:opacity-80 transition-opacity" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge tone={statusTone(m.status)}>{m.status}</Badge>
                <select
                  value={m.status}
                  onChange={(e) => updateMaintenance({ id: m.id, status: e.target.value })}
                  className="text-xs rounded-lg border border-border bg-background px-2 py-1.5"
                >
                  {ALL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
          ))}
          <OpsPagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />
        </div>
      )}
    </div>
  );
}
