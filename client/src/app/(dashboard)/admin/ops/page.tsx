"use client";

import Link from "next/link";
import {
  useGetOpsSummaryQuery,
  useGetOpsApplicationsQuery,
  useGetOpsLeasesQuery,
  useGetOpsBookingsQuery,
  useOpsCountersignLeaseMutation,
  useOpsConfirmBookingMutation,
  useUpdateApplicationStatusMutation,
} from "@/state/api";
import { Button } from "@/components/ui/button";
import { useState } from "react";
import {
  FileText, Building, PenLine, Wrench, CalendarDays, ArrowRight,
  CheckCircle, XCircle, Loader2, Clock, AlertTriangle,
} from "lucide-react";
import { Badge, fmtNaira, OpsEmpty } from "@/components/ops/primitives";
import { toast } from "sonner";

const SummaryCard = ({
  icon: Icon, label, value, tone, sub,
}: { icon: any; label: string; value: any; tone: string; sub?: string }) => (
  <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
    <div className="flex items-center justify-between">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${tone}`}>
        <Icon className="w-5 h-5" />
      </div>
      {sub && <span className="text-[11px] text-muted-foreground">{sub}</span>}
    </div>
    <p className="text-2xl font-bold text-foreground mt-3">{value ?? "—"}</p>
    <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
  </div>
);

export default function OpsOverview() {
  const { data: summary } = useGetOpsSummaryQuery();
  const { data: apps } = useGetOpsApplicationsQuery({ status: "Pending", pageSize: 5 });
  const { data: signLeases } = useGetOpsLeasesQuery({ status: "TenantSigned", pageSize: 5 });
  const { data: bookings } = useGetOpsBookingsQuery({ status: "Pending", pageSize: 5 });
  const [updateStatus] = useUpdateApplicationStatusMutation();
  const [countersign] = useOpsCountersignLeaseMutation();
  const [confirmBooking] = useOpsConfirmBookingMutation();
  const [actingId, setActingId] = useState<number | null>(null);

  const decide = async (id: number, status: "Approved" | "Denied") => {
    setActingId(id);
    try {
      let rejectionReason: string | undefined;
      if (status === "Denied") rejectionReason = window.prompt("Reason for denial (shared with applicant):") || "Not approved";
      await updateStatus({ id, status, rejectionReason }).unwrap();
      toast.success(`Application ${status.toLowerCase()}`);
    } catch (e: any) {
      toast.error(e?.data?.message || "Action failed");
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="space-y-7">
      {/* SLA / workload cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard icon={FileText} label="Pending applications" value={summary?.pendingApplications}
          tone="bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
          sub={summary?.staleApplications ? `${summary.staleApplications} overdue` : undefined} />
        <SummaryCard icon={PenLine} label="Leases awaiting signature" value={summary?.leasesAwaitingSignature}
          tone="bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300"
          sub={summary?.pendingRenewals ? `${summary.pendingRenewals} renewal request(s)` : undefined} />
        <SummaryCard icon={Wrench} label="Open maintenance" value={summary?.openMaintenance}
          tone="bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300"
          sub={summary?.staleMaintenance ? `${summary.staleMaintenance} >3d` : undefined} />
        <SummaryCard icon={Building} label="Managed properties" value={summary?.managedProperties}
          tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" />
      </div>

      {/* SLA banner */}
      {(summary?.staleApplications > 0 || summary?.staleMaintenance > 0 || summary?.pendingRenewals > 0) && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 p-4">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-800 dark:text-amber-200">
            {summary?.staleApplications > 0 && <><b>{summary.staleApplications}</b> application(s) pending over 24h. </>}
            {summary?.staleMaintenance > 0 && <><b>{summary.staleMaintenance}</b> maintenance request(s) open over 3 days. </>}
            {summary?.pendingRenewals > 0 && <><b>{summary.pendingRenewals}</b> lease renewal request(s) awaiting a decision. </>}
            Prioritise these to stay within SLA.
          </p>
        </div>
      )}

      {/* Pending applications — top 5 with inline decision */}
      <Section title="Applications awaiting review" href="/admin/ops/applications" icon={FileText}>
        {!apps ? null : apps.data.length === 0 ? (
          <OpsEmpty icon={CheckCircle} label="No applications awaiting review." />
        ) : (
          <div className="space-y-2.5">
            {apps.data.map((app: any) => (
              <div key={app.id} className="bg-card rounded-2xl border border-border/50 shadow-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-foreground truncate">{app.property?.name}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {app.name || app.tenant?.name} · {app.email || app.tenant?.email}
                    {app.tenant?.rentScore != null && <> · Score {app.tenant.rentScore}</>}
                  </p>
                  {app.tenantConcurrency?.affordabilityFlag && (
                    <span className="inline-block mt-1"><Badge tone="rose">Rent burden high</Badge></span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button onClick={() => decide(app.id, "Denied")} disabled={actingId === app.id}
                    variant="outline" className="rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50 h-9">
                    <XCircle className="w-4 h-4 mr-1.5" /> Deny
                  </Button>
                  <Button onClick={() => decide(app.id, "Approved")} disabled={actingId === app.id}
                    className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 h-9">
                    {actingId === app.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle className="w-4 h-4 mr-1.5" /> Approve</>}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* Leases awaiting countersignature */}
      <Section title="Leases awaiting countersignature" href="/admin/ops/leases" icon={PenLine}>
        {!signLeases ? null : signLeases.data.length === 0 ? (
          <OpsEmpty icon={PenLine} label="No leases awaiting Havyn's signature." />
        ) : (
          <div className="space-y-2.5">
            {signLeases.data.map((l: any) => (
              <div key={l.id} className="bg-card rounded-2xl border border-border/50 shadow-sm p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-foreground truncate">{l.property?.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{l.tenant?.name} · {l.tenant?.email}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <Badge tone="amber">{l.leaseStatus}</Badge>
                  <Button onClick={() => countersign(l.id)} className="rounded-xl bg-primary-700 text-white hover:bg-primary-800 h-9">
                    <PenLine className="w-4 h-4 mr-1.5" /> Countersign
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      {/* Bookings awaiting confirmation */}
      <Section title="Bookings awaiting confirmation" href="/admin/ops/bookings" icon={CalendarDays}>
        {!bookings ? null : bookings.data.filter((b: any) => b.paidAt).length === 0 ? (
          <OpsEmpty icon={CalendarDays} label="No paid bookings awaiting confirmation." />
        ) : (
          <div className="space-y-2.5">
            {bookings.data.filter((b: any) => b.paidAt).map((b: any) => (
              <div key={b.id} className="bg-card rounded-2xl border border-border/50 shadow-sm p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-foreground truncate">{b.property?.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{b.tenant?.name} · {b.nights} night{b.nights === 1 ? "" : "s"} · {fmtNaira(b.totalAmount)}</p>
                </div>
                <Button onClick={() => confirmBooking(b.id)} className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 h-9 shrink-0">
                  <CheckCircle className="w-4 h-4 mr-1.5" /> Confirm
                </Button>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function Section({ title, href, icon: Icon, children }: { title: string; href: string; icon: any; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Icon className="w-4 h-4 text-muted-foreground" /> {title}
        </h3>
        <Link href={href} className="flex items-center gap-1 text-xs font-medium text-primary-700 dark:text-primary-300 hover:underline">
          View all <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
      {children}
    </div>
  );
}
