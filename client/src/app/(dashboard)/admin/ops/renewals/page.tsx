"use client";

import { useCallback, useState } from "react";
import {
  useGetOpsRenewalsQuery,
  useOpsProcessRenewalMutation,
  useOpsBulkProcessRenewalsMutation,
} from "@/state/api";
import { RefreshCw, CheckCircle, XCircle, CheckSquare } from "lucide-react";
import {
  OpsToolbar,
  OpsPagination,
  OpsLoading,
  OpsEmpty,
  Badge,
  fmtNaira,
  OpsBulkBar,
  OpsCheckbox,
} from "@/components/ops/primitives";
import { useRowNav } from "@/components/ops/useRowNav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

export default function OpsRenewalsPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { data, isFetching } = useGetOpsRenewalsQuery({ q, page, pageSize });
  const [processRenewal, { isLoading: processing }] = useOpsProcessRenewalMutation();
  const [bulkProcess, { isLoading: bulkBusy }] = useOpsBulkProcessRenewalsMutation();

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [newRent, setNewRent] = useState("");
  const [duration, setDuration] = useState("12");
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const rows = data?.data ?? [];

  const onSearch = (v: string) => { setQ(v); setPage(1); setSelected(new Set()); };
  const onPage = (p: number) => { setPage(p); setSelected(new Set()); };

  const toggleSelect = useCallback((id: number, on?: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const want = on ?? !next.has(id);
      want ? next.add(id) : next.delete(id);
      return next;
    });
  }, []);

  // ↑/↓ (or j/k) highlight a row, Enter toggles it into the bulk selection.
  const { rowProps } = useRowNav(rows.length, (i) => {
    const lease = rows[i];
    if (lease) toggleSelect(lease.id);
  });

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

  const doBulk = async (action: "approve" | "reject") => {
    const ids = [...selected];
    if (ids.length === 0) return;
    const msg =
      action === "approve"
        ? `Approve ${ids.length} renewal${ids.length === 1 ? "" : "s"}? Each keeps its current rent on a 12-month term and the tenant gets a renewal invoice. To change rent or duration, approve that lease individually instead.`
        : `Reject ${ids.length} renewal request${ids.length === 1 ? "" : "s"}? Tenants will be notified.`;
    if (!window.confirm(msg)) return;
    try {
      const res = await bulkProcess({ ids, action }).unwrap();
      if (res.succeeded.length) toast.success(`${res.succeeded.length} renewal${res.succeeded.length === 1 ? "" : "s"} ${action === "approve" ? "approved" : "rejected"}.`);
      if (res.failed.length) toast.error(`${res.failed.length} failed — e.g. ${res.failed[0].reason}`);
      setSelected(new Set());
    } catch (e: any) {
      toast.error(e?.data?.message || "Bulk action failed");
    }
  };

  return (
    <div className="space-y-4">
      <OpsToolbar q={q} onQ={onSearch} placeholder="Search property or tenant…"
        right={
          rows.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl h-[42px]"
              onClick={() => setSelected(new Set(rows.map((l: any) => l.id)))}
            >
              <CheckSquare className="w-4 h-4 mr-1.5" />
              Select all {rows.length}
            </Button>
          ) : undefined
        }
      />

      <OpsBulkBar count={selected.size} onClear={() => setSelected(new Set())} busy={bulkBusy}>
        <Button size="sm" disabled={bulkBusy} onClick={() => doBulk("reject")}
          variant="outline"
          className="rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50 dark:border-rose-900 dark:hover:bg-rose-950/40">
          <XCircle className="w-3.5 h-3.5 mr-1" /> Reject {selected.size}
        </Button>
        <Button size="sm" disabled={bulkBusy} onClick={() => doBulk("approve")}
          className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700">
          <CheckCircle className="w-3.5 h-3.5 mr-1" /> Approve {selected.size}
        </Button>
      </OpsBulkBar>

      {isFetching && !data ? (
        <OpsLoading />
      ) : rows.length === 0 ? (
        <OpsEmpty icon={RefreshCw} label="No pending renewal requests." />
      ) : (
        <div className="space-y-2.5">
          {rows.map((lease: any, idx: number) => {
            const endDate = new Date(lease.endDate);
            const daysLeft = Math.ceil((endDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000));
            const nav = rowProps(idx);
            return (
              <div
                key={lease.id}
                data-rownav={nav["data-rownav"]}
                onMouseEnter={nav.onMouseEnter}
                className={`bg-card rounded-2xl border border-border/50 shadow-sm p-4 ${nav.className}`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <OpsCheckbox
                        checked={selected.has(lease.id)}
                        onChange={(v) => toggleSelect(lease.id, v)}
                        label={`Select renewal for ${lease.property?.name ?? "lease " + lease.id}`}
                      />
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
          <OpsPagination page={page} pageSize={pageSize} total={data!.total} onPage={onPage} />
        </div>
      )}
    </div>
  );
}
