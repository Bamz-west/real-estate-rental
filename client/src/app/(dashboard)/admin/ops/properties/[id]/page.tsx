"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  useGetOpsPropertyQuery,
  useUpdateApplicationStatusMutation,
  useOpsCountersignLeaseMutation,
  useOpsUpdateMaintenanceMutation,
  useOpsConfirmBookingMutation,
} from "@/state/api";
import { Button } from "@/components/ui/button";
import {
  Building, MapPin, ArrowLeft, User, Mail, Phone, FileText, ScrollText, Wrench,
  CalendarDays, CheckCircle, XCircle, PenLine, Loader2, Gauge,
} from "lucide-react";
import { OpsLoading, OpsEmpty, Badge, statusTone, fmtNaira } from "@/components/ops/primitives";
import { toast } from "sonner";

const ALL_MAINT = ["Submitted", "Acknowledged", "InProgress", "Completed", "Cancelled"];

export default function OpsPropertyDetail() {
  const params = useParams();
  const id = Number(params.id);
  const { data, isLoading } = useGetOpsPropertyQuery(id);
  const [updateStatus] = useUpdateApplicationStatusMutation();
  const [countersign] = useOpsCountersignLeaseMutation();
  const [updateMaintenance] = useOpsUpdateMaintenanceMutation();
  const [confirmBooking] = useOpsConfirmBookingMutation();
  const [actingId, setActingId] = useState<number | null>(null);

  if (isLoading) return <OpsLoading />;
  if (!data?.property) return <OpsEmpty icon={Building} label="Property not found or not Havyn-managed." />;

  const { property: p, applications, leases, maintenance, bookings, stats } = data;

  const decide = async (appId: number, decision: "Approved" | "Denied") => {
    setActingId(appId);
    try {
      let rejectionReason: string | undefined;
      if (decision === "Denied") rejectionReason = window.prompt("Reason for denial (shared with applicant):") || "Not approved";
      await updateStatus({ id: appId, status: decision, rejectionReason }).unwrap();
      toast.success(`Application ${decision.toLowerCase()}`);
    } catch (e: any) {
      toast.error(e?.data?.message || "Action failed");
    } finally {
      setActingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Link href="/admin/ops/properties" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" /> Back to portfolio
      </Link>

      {/* Property header */}
      <div className="bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden">
        <div className="flex flex-col sm:flex-row">
          <div className="relative w-full sm:w-56 h-40 sm:h-auto bg-muted shrink-0">
            {p.photoUrls?.[0] ? (
              <Image src={p.photoUrls[0]} alt={p.name} fill className="object-cover" sizes="224px" />
            ) : (
              <div className="w-full h-full flex items-center justify-center"><Building className="w-8 h-8 text-muted-foreground/40" /></div>
            )}
          </div>
          <div className="p-5 flex-1 min-w-0 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xl font-bold text-foreground truncate">{p.name}</h2>
                <p className="flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="w-3.5 h-3.5" />{p.location?.address}, {p.location?.city}
                </p>
              </div>
              <Badge tone={statusTone(p.status)}>{p.status}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {fmtNaira(p.pricePerMonth)}/mo · {p.beds} bd · {p.baths} ba · {p.totalUnits} unit{p.totalUnits === 1 ? "" : "s"}
            </p>
            {p.landlord && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground border-t border-border/50 pt-3">
                <span className="font-medium text-foreground">Owner</span>
                <span className="flex items-center gap-1"><User className="w-3.5 h-3.5" />{p.landlord.name}</span>
                {p.landlord.email && <span className="flex items-center gap-1"><Mail className="w-3.5 h-3.5" />{p.landlord.email}</span>}
                {p.landlord.phoneNumber && <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{p.landlord.phoneNumber}</span>}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Stat row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MiniStat icon={FileText} label="Pending apps" value={stats.pendingApplications} />
        <MiniStat icon={ScrollText} label="Active leases" value={stats.activeLeases} />
        <MiniStat icon={Wrench} label="Open maintenance" value={stats.openMaintenance} />
        <MiniStat icon={CalendarDays} label="Live bookings" value={stats.liveBookings} />
      </div>

      {/* Applications */}
      <Block title="Applications" icon={FileText}>
        {applications.length === 0 ? <OpsEmpty icon={FileText} label="No applications." /> : (
          <div className="space-y-2">
            {applications.map((a: any) => (
              <Row key={a.id}
                main={a.tenant?.name || a.name}
                sub={`${a.tenant?.email || a.email}`}
                badge={<Badge tone={a.status === "Approved" ? "green" : a.status === "Denied" ? "rose" : "amber"}>{a.status}</Badge>}
                extra={a.tenant?.rentScore != null ? <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Gauge className="w-3 h-3" />{a.tenant.rentScore}</span> : null}
                action={a.status === "Pending" ? (
                  <div className="flex items-center gap-2">
                    <Button onClick={() => decide(a.id, "Denied")} disabled={actingId === a.id} variant="outline" className="rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50 h-9 px-3">
                      <XCircle className="w-4 h-4" />
                    </Button>
                    <Button onClick={() => decide(a.id, "Approved")} disabled={actingId === a.id} className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 h-9 px-3">
                      {actingId === a.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                    </Button>
                  </div>
                ) : null}
              />
            ))}
          </div>
        )}
      </Block>

      {/* Leases */}
      <Block title="Leases" icon={ScrollText}>
        {leases.length === 0 ? <OpsEmpty icon={ScrollText} label="No leases." /> : (
          <div className="space-y-2">
            {leases.map((l: any) => (
              <Row key={l.id}
                main={l.tenant?.name}
                sub={`${l.tenant?.email}${l.rent ? ` · ${fmtNaira(l.rent)}` : ""}`}
                badge={<Badge tone={statusTone(l.leaseStatus)}>{l.leaseStatus}</Badge>}
                action={l.leaseStatus === "TenantSigned" ? (
                  <Button onClick={() => countersign(l.id)} className="rounded-xl bg-primary-700 text-white hover:bg-primary-800 h-9">
                    <PenLine className="w-4 h-4 mr-1.5" /> Countersign
                  </Button>
                ) : null}
              />
            ))}
          </div>
        )}
      </Block>

      {/* Maintenance */}
      <Block title="Maintenance" icon={Wrench}>
        {maintenance.length === 0 ? <OpsEmpty icon={Wrench} label="No maintenance requests." /> : (
          <div className="space-y-2">
            {maintenance.map((m: any) => (
              <Row key={m.id}
                main={m.title}
                sub={m.tenant?.name}
                badge={<Badge tone={statusTone(m.status)}>{m.status}</Badge>}
                action={
                  <select value={m.status} onChange={(e) => updateMaintenance({ id: m.id, status: e.target.value })}
                    className="text-xs rounded-lg border border-border bg-background px-2 py-1.5">
                    {ALL_MAINT.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                }
              />
            ))}
          </div>
        )}
      </Block>

      {/* Bookings */}
      <Block title="Bookings" icon={CalendarDays}>
        {bookings.length === 0 ? <OpsEmpty icon={CalendarDays} label="No bookings." /> : (
          <div className="space-y-2">
            {bookings.map((b: any) => (
              <Row key={b.id}
                main={b.tenant?.name}
                sub={`${b.nights} night${b.nights === 1 ? "" : "s"} · ${fmtNaira(b.totalAmount)}${b.paidAt ? " · Paid" : ""}`}
                badge={<Badge tone={statusTone(b.status)}>{b.status}</Badge>}
                action={b.status === "Pending" && b.paidAt ? (
                  <Button onClick={() => confirmBooking(b.id)} className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 h-9">
                    <CheckCircle className="w-4 h-4 mr-1.5" /> Confirm
                  </Button>
                ) : null}
              />
            ))}
          </div>
        )}
      </Block>
    </div>
  );
}

function MiniStat({ icon: Icon, label, value }: { icon: any; label: string; value: number }) {
  return (
    <div className="bg-card rounded-xl border border-border/50 p-3.5 flex items-center gap-3">
      <div className="w-9 h-9 rounded-lg bg-muted flex items-center justify-center"><Icon className="w-4 h-4 text-muted-foreground" /></div>
      <div>
        <p className="text-lg font-bold text-foreground leading-none">{value}</p>
        <p className="text-[11px] text-muted-foreground mt-1">{label}</p>
      </div>
    </div>
  );
}

function Block({ title, icon: Icon, children }: { title: string; icon: any; children: React.ReactNode }) {
  return (
    <div className="space-y-2.5">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Icon className="w-4 h-4 text-muted-foreground" /> {title}
      </h3>
      {children}
    </div>
  );
}

function Row({ main, sub, badge, extra, action }: { main: string; sub?: string; badge?: React.ReactNode; extra?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="bg-card rounded-xl border border-border/50 p-3.5 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-medium text-foreground truncate">{main}</p>
          {badge}
          {extra}
        </div>
        {sub && <p className="text-xs text-muted-foreground truncate">{sub}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
