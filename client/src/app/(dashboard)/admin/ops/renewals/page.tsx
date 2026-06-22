"use client";

import { useState } from "react";
import { useGetOpsRenewalsQuery, useOpsProcessRenewalMutation } from "@/state/api";
import { RefreshCw, CheckCircle, XCircle } from "lucide-react";
import { OpsToolbar, OpsPagination, OpsLoading, OpsEmpty, Badge, fmtNaira } from "@/components/ops/primitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function OpsRenewalsPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { data, isFetching } = useGetOpsRenewalsQuery({ q, page, pageSize });
  const [processRenewal, { isLoading: processing }] = useOpsProcessRenewalMutation();

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [newRent, setNewRent] = useState("");
  const [duration, setDuration] = useState("12");

  const onSearch = (v: string) => { setQ(v); setPage(1); };

  const handleApprove = async (leaseId: number) => {
    await processRenewal({
      id: leaseId,
      action: "approve",
      newRent: newRent ? Number(newRent) : undefined,
      durationMonths: Number(duration) || 12,
    });
    setExpandedId(null);
    setNewRent("");
  };

  return (
    <div className="space-y-4">
      <OpsToolbar q={q} onQ={onSearch} placeholder="Search property or tenant…" />

      {isFetching && !data ? (
        <OpsLoading />
      ) : !data || data.data.length === 0 ? (
        <OpsEmpty icon={RefreshCw} label="No pending renewal requests." />
      ) : (
        <div className="space-y-2.5">
          {data.data.map((lease: any) => {
            const endDate = new Date(lease.endDate);
            const daysLeft = Math.ceil((endDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
            return (
              <div key={lease.id} className="bg-card rounded-2xl border border-border/50 shadow-sm p-4">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium text-foreground truncate">{lease.property?.name}</p>
                      <Badge tone="amber">Renewal requested</Badge>
                      {daysLeft <= 30 && (
                        <Badge tone={daysLeft <= 0 ? "rose" : "amber"}>
                          {daysLeft <= 0 ? "Lease expired" : `Ends in ${daysLeft}d`}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {lease.tenant?.name} · {lease.tenant?.email}
                      {lease.tenant?.phoneNumber ? ` · ${lease.tenant.phoneNumber}` : ""}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Current term ends {endDate.toLocaleDateString()} · {fmtNaira(lease.rent)}
                      {lease.property?.paymentFrequency ? ` (${lease.property.paymentFrequency})` : ""}
                    </p>
                    {lease.renewalNote && (
                      <p className="text-xs text-muted-foreground mt-2 bg-muted rounded-xl p-2.5 italic">
                        &ldquo;{lease.renewalNote}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 shrink-0">
                    {expandedId === lease.id ? (
                      <div className="space-y-2 min-w-[190px]">
                        <div>
                          <label className="text-xs font-medium text-muted-foreground mb-1 block">
                            New rent (₦, blank = keep {fmtNaira(lease.rent)})
                          </label>
                          <Input
                            type="number"
                            placeholder={String(lease.rent)}
                            value={newRent}
                            onChange={(e) => setNewRent(e.target.value)}
                            className="rounded-xl h-8 text-sm"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-medium text-muted-foreground mb-1 block">Duration (months)</label>
                          <Input
                            type="number"
                            value={duration}
                            onChange={(e) => setDuration(e.target.value)}
                            className="rounded-xl h-8 text-sm"
                          />
                        </div>
                        <p className="text-[11px] text-muted-foreground leading-snug">
                          Approving issues the tenant a renewal invoice: first-period rent +
                          a reduced 5% agency fee (legal & application waived).
                        </p>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            disabled={processing}
                            className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 flex-1"
                            onClick={() => handleApprove(lease.id)}
                          >
                            <CheckCircle className="w-3.5 h-3.5 mr-1" /> Confirm
                          </Button>
                          <Button size="sm" variant="outline" className="rounded-xl" onClick={() => setExpandedId(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
                          onClick={() => { setExpandedId(lease.id); setNewRent(""); setDuration("12"); }}
                        >
                          <CheckCircle className="w-3.5 h-3.5 mr-1" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={processing}
                          className="rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/40"
                          onClick={() => processRenewal({ id: lease.id, action: "reject" })}
                        >
                          <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                        </Button>
                      </>
                    )}
                  </div>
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
