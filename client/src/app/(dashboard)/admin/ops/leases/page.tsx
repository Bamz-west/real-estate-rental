"use client";

import { useState } from "react";
import { useGetOpsLeasesQuery, useOpsCountersignLeaseMutation } from "@/state/api";
import { Button } from "@/components/ui/button";
import { PenLine, Loader2, ScrollText } from "lucide-react";
import { OpsToolbar, OpsPagination, OpsLoading, OpsEmpty, Badge, statusTone, fmtNaira } from "@/components/ops/primitives";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "TenantSigned", label: "Awaiting countersign" },
  { value: "Active", label: "Active" },
  { value: "Pending", label: "Pending" },
];

export default function OpsLeasesPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { data, isFetching } = useGetOpsLeasesQuery({ q, status: status || undefined, page, pageSize });
  const [countersign] = useOpsCountersignLeaseMutation();
  const [signingId, setSigningId] = useState<number | null>(null);

  const onSearch = (v: string) => { setQ(v); setPage(1); };
  const onStatus = (v: string) => { setStatus(v); setPage(1); };

  const doSign = async (id: number) => {
    setSigningId(id);
    try { await countersign(id).unwrap(); } catch { /* toast in api */ } finally { setSigningId(null); }
  };

  return (
    <div className="space-y-4">
      <OpsToolbar q={q} onQ={onSearch} status={status} onStatus={onStatus}
        statusOptions={STATUS_OPTIONS} placeholder="Search property or tenant…" />

      {isFetching && !data ? (
        <OpsLoading />
      ) : !data || data.data.length === 0 ? (
        <OpsEmpty icon={ScrollText} label="No leases match your filters." />
      ) : (
        <div className="space-y-2.5">
          {data.data.map((l: any) => (
            <div key={l.id} className="bg-card rounded-2xl border border-border/50 shadow-sm p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-medium text-foreground truncate">{l.property?.name}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {l.tenant?.name} · {l.tenant?.email}
                  {l.rent ? <> · {fmtNaira(l.rent)}</> : null}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <Badge tone={statusTone(l.leaseStatus)}>{l.leaseStatus}</Badge>
                {l.leaseStatus === "TenantSigned" && (
                  <Button onClick={() => doSign(l.id)} disabled={signingId === l.id}
                    className="rounded-xl bg-primary-700 text-white hover:bg-primary-800 h-9">
                    {signingId === l.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><PenLine className="w-4 h-4 mr-1.5" /> Countersign</>}
                  </Button>
                )}
              </div>
            </div>
          ))}
          <OpsPagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />
        </div>
      )}
    </div>
  );
}
