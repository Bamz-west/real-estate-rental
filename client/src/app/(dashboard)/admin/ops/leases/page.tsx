"use client";

import { useState } from "react";
import {
  useGetOpsLeasesQuery,
  useOpsCountersignLeaseMutation,
  useOpsReviewLeaseTerminationMutation,
  useOpsReleaseLeaseUnitMutation,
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
} from "lucide-react";
import { OpsToolbar, OpsPagination, OpsLoading, OpsEmpty, Badge, statusTone, fmtNaira } from "@/components/ops/primitives";
import { downloadWithAuth } from "@/lib/utils";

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
  const [reviewTermination] = useOpsReviewLeaseTerminationMutation();
  const [releaseUnit] = useOpsReleaseLeaseUnitMutation();
  const [signingId, setSigningId] = useState<number | null>(null);
  const [terminationActionId, setTerminationActionId] = useState<number | null>(null);

  const now = new Date();

  const onSearch = (v: string) => { setQ(v); setPage(1); };
  const onStatus = (v: string) => { setStatus(v); setPage(1); };

  const doSign = async (id: number) => {
    setSigningId(id);
    try { await countersign(id).unwrap(); } catch { /* toast in api */ } finally { setSigningId(null); }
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
        statusOptions={STATUS_OPTIONS} placeholder="Search property or tenant…" />

      {isFetching && !data ? (
        <OpsLoading />
      ) : !data || data.data.length === 0 ? (
        <OpsEmpty icon={ScrollText} label="No leases match your filters." />
      ) : (
        <div className="space-y-3">
          {data.data.map((l: any) => {
            const needsCounterSign = l.leaseStatus === "TenantSigned";
            const dl = daysLeft(l.endDate);
            const isExpiringSoon = l.leaseStatus === "Active" && dl !== null && dl > 0 && dl <= 30;
            const canReleaseUnit = l.leaseStatus === "Active" && l.unitsLeased > 1 && l.occupiedUnits?.length > 1;

            return (
              <div
                key={l.id}
                className={`bg-card rounded-2xl border shadow-sm p-4 sm:p-5 ${
                  needsCounterSign ? "border-amber-300 dark:border-amber-700"
                  : l.terminationStatus === "Requested" ? "border-rose-200 dark:border-rose-900"
                  : "border-border/50"
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  {/* Left: lease details */}
                  <div className="flex-1 min-w-0">
                    {/* Property + units */}
                    <div className="flex items-center gap-2 flex-wrap">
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
          <OpsPagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />
        </div>
      )}
    </div>
  );
}
