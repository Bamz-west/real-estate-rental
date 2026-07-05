"use client";

import { Suspense, useCallback, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  useGetOpsLeasesQuery,
  useOpsCountersignLeaseMutation,
  useOpsReviewLeaseTerminationMutation,
  useOpsReleaseLeaseUnitMutation,
  useOpsBulkCountersignMutation,
} from "@/state/api";
import { Button } from "@/components/ui/button";
import {
  PenLine,
  Loader2,
  ScrollText,
  Layers,
  Home,
  MapPin,
  User,
  Mail,
  Phone,
  Calendar,
  Download,
  CheckCircle,
  Clock,
  ShieldCheck,
  CheckSquare,
} from "lucide-react";
import {
  OpsToolbar,
  OpsPagination,
  OpsLoading,
  OpsEmpty,
  Badge,
  statusTone,
  fmtNaira,
  AgingBadge,
  OpsBulkBar,
  OpsCheckbox,
} from "@/components/ops/primitives";
import { useRowNav } from "@/components/ops/useRowNav";
import { downloadWithAuth } from "@/lib/utils";
import { toast } from "sonner";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "TenantSigned", label: "Awaiting countersign" },
  { value: "Active", label: "Active" },
  { value: "Pending", label: "Pending" },
];

function OpsLeasesInner() {
  // Command-bar hits deep-link here as /admin/ops/leases?q=<tenant>.
  const initialQ = useSearchParams().get("q") ?? "";
  const [q, setQ] = useState(initialQ);
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { data, isFetching } = useGetOpsLeasesQuery({ q, status: status || undefined, page, pageSize });
  const [countersign] = useOpsCountersignLeaseMutation();
  const [bulkCountersign, { isLoading: bulkBusy }] = useOpsBulkCountersignMutation();
  const [reviewTermination] = useOpsReviewLeaseTerminationMutation();
  const [releaseUnit] = useOpsReleaseLeaseUnitMutation();
  const [signingId, setSigningId] = useState<number | null>(null);
  const [terminationActionId, setTerminationActionId] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());

  const now = new Date();
  const rows = data?.data ?? [];
  const awaiting = useMemo(() => rows.filter((l: any) => l.leaseStatus === "TenantSigned"), [rows]);

  const onSearch = (v: string) => { setQ(v); setPage(1); setSelected(new Set()); };
  const onStatus = (v: string) => { setStatus(v); setPage(1); setSelected(new Set()); };
  const onPage = (p: number) => { setPage(p); setSelected(new Set()); };

  const toggleSelect = useCallback((id: number, on?: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const want = on ?? !next.has(id);
      want ? next.add(id) : next.delete(id);
      return next;
    });
  }, []);

  // Keyboard nav: ↑/↓ (or j/k) highlight a row, Enter toggles its selection
  // when it's awaiting countersign.
  const { rowProps } = useRowNav(rows.length, (i) => {
    const l = rows[i];
    if (l?.leaseStatus === "TenantSigned") toggleSelect(l.id);
  });

  const doSign = async (id: number) => {
    setSigningId(id);
    try { await countersign(id).unwrap(); } catch { /* toast in api */ } finally { setSigningId(null); }
  };

  const doBulkSign = async () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    if (!window.confirm(`Countersign ${ids.length} lease${ids.length === 1 ? "" : "s"} as Havyn's agent?`)) return;
    try {
      const res = await bulkCountersign(ids).unwrap();
      if (res.succeeded.length) toast.success(`${res.succeeded.length} lease${res.succeeded.length === 1 ? "" : "s"} countersigned.`);
      if (res.failed.length) toast.error(`${res.failed.length} failed — e.g. ${res.failed[0].reason}`);
      setSelected(new Set());
    } catch (e: any) {
      toast.error(e?.data?.message || "Bulk countersign failed");
    }
  };

  const doReviewTermination = async (id: number, action: "approve" | "reject") => {
    let note: string | undefined;
    if (action === "reject") {
      note = window.prompt("Reason for declining (shared with the tenant):") || undefined;
      if (note === undefined) return;
    } else if (
      !window.confirm("Approve termination? The lease will end, its units freed, and any deposit enters the release window.")
    ) {
      return;
    }
    setTerminationActionId(id);
    try { await reviewTermination({ id, action, note }).unwrap(); } catch { /* toast */ } finally { setTerminationActionId(null); }
  };

  const doReleaseUnit = async (id: number, unitId: number) => {
    if (!window.confirm("Release this unit? Rent and remaining payments reduce to the new unit count, and one unit's deposit enters the release window.")) return;
    try { await releaseUnit({ id, unitId }).unwrap(); } catch { /* toast */ }
  };

  const downloadPdf = (id: number) =>
    downloadWithAuth(
      `${process.env.NEXT_PUBLIC_API_BASE_URL}/ops/leases/${id}/pdf`,
      `lease-agreement-${id}.pdf`
    );

  const daysLeft = (endDate?: string) =>
    endDate ? Math.ceil((new Date(endDate).getTime() - now.getTime()) / (1000 * 60 * 60 * 24)) : null;

  return (
    <div className="space-y-4">
      <OpsToolbar q={q} onQ={onSearch} status={status} onStatus={onStatus}
        statusOptions={STATUS_OPTIONS} placeholder="Search property or tenant…"
        right={
          awaiting.length > 0 ? (
            <Button
              variant="outline"
              size="sm"
              className="rounded-xl h-[42px]"
              onClick={() => setSelected(new Set(awaiting.map((l: any) => l.id)))}
            >
              <CheckSquare className="w-4 h-4 mr-1.5" />
              Select {awaiting.length} awaiting
            </Button>
          ) : undefined
        }
      />

      <OpsBulkBar count={selected.size} onClear={() => setSelected(new Set())} busy={bulkBusy}>
        <Button size="sm" disabled={bulkBusy} onClick={doBulkSign}
          className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700">
          <PenLine className="w-4 h-4 mr-1.5" /> Countersign {selected.size}
        </Button>
      </OpsBulkBar>

      {isFetching && !data ? (
        <OpsLoading />
      ) : rows.length === 0 ? (
        <OpsEmpty icon={ScrollText} label="No leases match your filters." />
      ) : (
        <div className="space-y-3">
          {rows.map((l: any, idx: number) => {
            const needsCounterSign = l.leaseStatus === "TenantSigned";
            const dl = daysLeft(l.endDate);
            const isExpiringSoon = l.leaseStatus === "Active" && dl !== null && dl > 0 && dl <= 30;
            const canReleaseUnit = l.leaseStatus === "Active" && l.unitsLeased > 1 && l.occupiedUnits?.length > 1;
            const nav = rowProps(idx);

            return (
              <div
                key={l.id}
                data-rownav={nav["data-rownav"]}
                onMouseEnter={nav.onMouseEnter}
                className={`bg-card rounded-2xl border shadow-sm p-4 sm:p-5 ${
                  needsCounterSign ? "border-amber-300 dark:border-amber-700"
                  : l.terminationStatus === "Requested" ? "border-rose-200 dark:border-rose-900"
                  : "border-border/50"
                } ${nav.className}`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  {/* Left: lease details */}
                  <div className="flex-1 min-w-0">
                    {/* Property + units */}
                    <div className="flex items-center gap-2 flex-wrap">
                      {needsCounterSign && (
                        <OpsCheckbox
                          checked={selected.has(l.id)}
                          onChange={(v) => toggleSelect(l.id, v)}
                          label={`Select lease ${l.id} for bulk countersign`}
                        />
                      )}
                      <Home className="w-4 h-4 text-muted-foreground shrink-0" />
                      <h3 className="font-semibold text-foreground truncate">{l.property?.name}</h3>
                      {l.unitsLeased > 1 ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded bg-primary-50 text-primary-700 dark:bg-primary-950/30 dark:text-primary-400">
                          <Layers className="w-3 h-3" />
                          {l.unitsLeased} units{l.unitNumbers ? ` · ${l.unitNumbers}` : ""}
                        </span>
                      ) : l.unitNumber ? (
                        <span className="text-xs text-muted-foreground">Unit {l.unitNumber}</span>
                      ) : null}
                    </div>

                    {/* Location + owner */}
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      {l.property?.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          {l.property.location.address}, {l.property.location.city}
                        </span>
                      )}
                      {l.property?.landlord?.name && (
                        <span className="flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3" /> Owner: {l.property.landlord.name}
                        </span>
                      )}
                    </div>

                    {/* Tenant */}
                    {l.tenant && (
                      <div className="bg-muted/50 rounded-xl p-3 mt-3">
                        <div className="flex items-center gap-2 mb-1">
                          <User className="w-3.5 h-3.5 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground">{l.tenant.name}</span>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          {l.tenant.email && <span className="flex items-center gap-1"><Mail className="w-3 h-3" />{l.tenant.email}</span>}
                          {l.tenant.phoneNumber && <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{l.tenant.phoneNumber}</span>}
                        </div>
                      </div>
                    )}

                    {/* Dates + rent */}
                    <div className="flex flex-wrap gap-4 text-sm mt-3">
                      {l.startDate && l.endDate && (
                        <span className="flex items-center gap-1.5 text-muted-foreground">
                          <Calendar className="w-3.5 h-3.5" />
                          {new Date(l.startDate).toLocaleDateString()} — {new Date(l.endDate).toLocaleDateString()}
                        </span>
                      )}
                      {l.rent ? <span className="font-semibold text-foreground">{fmtNaira(l.rent)}/mo</span> : null}
                    </div>

                    {/* Status badges */}
                    <div className="flex items-center gap-2 mt-3 flex-wrap">
                      <Badge tone={statusTone(l.leaseStatus)}>{l.leaseStatus}</Badge>
                      {needsCounterSign && <AgingBadge since={l.acceptedAt} />}
                      {isExpiringSoon && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400">
                          <Clock className="w-3 h-3" /> {dl} days left
                        </span>
                      )}
                      {l.managerSignedAt && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400">
                          <CheckCircle className="w-3 h-3" />
                          {l.managerSignedByName || "Co-signed"}
                        </span>
                      )}
                    </div>

                    {/* Pending termination request */}
                    {l.terminationStatus === "Requested" && (
                      <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/20 dark:border-rose-900 p-3">
                        <p className="text-sm font-medium text-rose-700 dark:text-rose-400">Tenant requested to end this lease</p>
                        {l.terminationReason && (
                          <p className="text-xs text-muted-foreground mt-0.5">&ldquo;{l.terminationReason}&rdquo;</p>
                        )}
                        <div className="flex gap-2 mt-2">
                          <Button size="sm" onClick={() => doReviewTermination(l.id, "approve")}
                            disabled={terminationActionId === l.id}
                            className="bg-rose-600 text-white rounded-xl hover:bg-rose-700">
                            Approve &amp; terminate
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => doReviewTermination(l.id, "reject")}
                            disabled={terminationActionId === l.id} className="rounded-xl">
                            Decline
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Release a single unit (partial cancellation) */}
                    {canReleaseUnit && (
                      <div className="mt-3 flex items-center gap-2">
                        <span className="text-xs text-muted-foreground">Release one unit:</span>
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            const unitId = Number(e.target.value);
                            if (unitId) doReleaseUnit(l.id, unitId);
                            e.target.value = "";
                          }}
                          className="px-2 py-1 rounded-lg border border-border bg-card text-xs text-foreground"
                        >
                          <option value="">Choose unit…</option>
                          {l.occupiedUnits.map((u: any) => (
                            <option key={u.id} value={u.id}>{u.label}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Right: actions */}
                  <div className="flex md:flex-col gap-2 shrink-0">
                    {needsCounterSign && (
                      <Button onClick={() => doSign(l.id)} disabled={signingId === l.id}
                        className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 h-9" size="sm">
                        {signingId === l.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><PenLine className="w-4 h-4 mr-1.5" /> Countersign</>}
                      </Button>
                    )}
                    <Button variant="outline" size="sm" className="rounded-xl h-9" onClick={() => downloadPdf(l.id)}>
                      <Download className="w-4 h-4 mr-1.5" /> PDF
                    </Button>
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

// useSearchParams needs a Suspense boundary for static prerendering.
export default function OpsLeasesPage() {
  return (
    <Suspense fallback={<OpsLoading />}>
      <OpsLeasesInner />
    </Suspense>
  );
}
