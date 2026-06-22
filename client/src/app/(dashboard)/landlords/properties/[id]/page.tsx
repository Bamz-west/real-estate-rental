"use client";

// Read-only owner view: Havyn manages the property, so the landlord gets a
// transparent window into tenancy, rent health, and maintenance — no actions.

import { use } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  useGetAuthUserQuery,
  useGetLandlordPropertyOverviewQuery,
} from "@/state/api";
import {
  ArrowLeft,
  Building,
  MapPin,
  User,
  Mail,
  Phone,
  Wrench,
  FileText,
  CalendarDays,
  ShieldCheck,
} from "lucide-react";

const fmtNaira = (n: number) => "₦" + Math.round(n || 0).toLocaleString();
const fmtDate = (d: string | Date) => new Date(d).toLocaleDateString();

const leaseTone: Record<string, string> = {
  Active: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
  Pending: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  TenantSigned: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  Expired: "bg-muted text-muted-foreground",
  Terminated: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
};

const paymentTone: Record<string, string> = {
  Paid: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
  Pending: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  PartiallyPaid: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  Overdue: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
};

function Stat({ label, value, icon: Icon }: { label: string; value: React.ReactNode; icon: any }) {
  return (
    <div className="bg-card rounded-2xl border border-border/50 p-4">
      <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
        <Icon className="w-3.5 h-3.5" /> {label}
      </div>
      <p className="text-lg font-semibold text-foreground">{value}</p>
    </div>
  );
}

export default function LandlordPropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: authUser } = useGetAuthUserQuery();
  const cognitoId = authUser?.cognitoInfo?.userId;
  const { data, isLoading, isError } = useGetLandlordPropertyOverviewQuery(
    { cognitoId: cognitoId!, propertyId: Number(id) },
    { skip: !cognitoId }
  );

  if (isLoading || !cognitoId) {
    return (
      <div className="p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-40 bg-muted rounded-2xl" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-20 bg-muted rounded-2xl" />)}
          </div>
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="p-8 text-center py-20">
        <Building className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
        <p className="text-muted-foreground">Property not found.</p>
        <Link href="/landlords/properties" className="text-sm text-primary-700 hover:underline mt-2 inline-block">
          Back to my properties
        </Link>
      </div>
    );
  }

  const { property, activeLease, pastLeases, maintenance, openMaintenance, pendingApplications } = data;
  const renewalRequested = activeLease?.renewalStatus === "Requested";

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <Link
        href="/landlords/properties"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> My properties
      </Link>

      {/* Header */}
      <div className="bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden">
        <div className="flex flex-col sm:flex-row">
          <div className="relative h-44 sm:h-auto sm:w-60 shrink-0 bg-muted">
            {property.photoUrls?.[0] ? (
              <Image src={property.photoUrls[0]} alt={property.name} fill className="object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center min-h-[11rem]">
                <Building className="h-8 w-8 text-muted-foreground" />
              </div>
            )}
          </div>
          <div className="p-5 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-foreground">{property.name}</h1>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                property.status === "Live"
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
              }`}>{property.status}</span>
            </div>
            <p className="flex items-center gap-1 text-sm text-muted-foreground mt-1">
              <MapPin className="w-3.5 h-3.5" />
              {property.location?.address}, {property.location?.city}
            </p>
            <p className="text-sm text-muted-foreground mt-3 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-primary-700" />
              Managed by Havyn — we handle applications, leases, rent collection and maintenance for you.
            </p>
            <p className="text-base font-semibold text-foreground mt-3">
              {fmtNaira(property.pricePerAnnum ?? property.pricePerMonth ?? 0)}
              <span className="text-xs font-normal text-muted-foreground">
                {" "}· {property.pricePerAnnum ? "per annum" : "per month"} · billed {property.paymentFrequency}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat icon={User} label="Occupancy" value={activeLease ? "Occupied" : "Vacant"} />
        <Stat icon={FileText} label="Pending applications" value={pendingApplications} />
        <Stat icon={Wrench} label="Open maintenance" value={openMaintenance} />
        <Stat
          icon={CalendarDays}
          label="Lease ends"
          value={activeLease ? fmtDate(activeLease.endDate) : "—"}
        />
      </div>

      {/* Current tenancy */}
      <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">Current tenancy</h2>
        {!activeLease ? (
          <p className="text-sm text-muted-foreground">No active lease — the property is vacant.</p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-medium text-foreground flex items-center gap-2">
                  {activeLease.tenant?.name}
                  <span className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${leaseTone[activeLease.leaseStatus] || "bg-muted text-muted-foreground"}`}>
                    {activeLease.leaseStatus}
                  </span>
                  {renewalRequested && (
                    <span className="text-[11px] px-2 py-0.5 rounded-md font-medium bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                      Renewal requested
                    </span>
                  )}
                </p>
                <div className="flex flex-wrap gap-3 text-xs text-muted-foreground mt-1">
                  {activeLease.tenant?.email && (
                    <span className="flex items-center gap-1"><Mail className="w-3 h-3" /> {activeLease.tenant.email}</span>
                  )}
                  {activeLease.tenant?.phoneNumber && (
                    <span className="flex items-center gap-1"><Phone className="w-3 h-3" /> {activeLease.tenant.phoneNumber}</span>
                  )}
                </div>
              </div>
              <div className="text-sm text-muted-foreground">
                {fmtDate(activeLease.startDate)} — {fmtDate(activeLease.endDate)} ·{" "}
                <span className="font-semibold text-foreground">{fmtNaira(activeLease.rent)}</span>
              </div>
            </div>

            {/* Recent rent payments */}
            {activeLease.payments?.length > 0 && (
              <div>
                <p className="text-xs font-medium text-muted-foreground mb-2">Recent rent payments</p>
                <div className="space-y-1.5">
                  {activeLease.payments.map((p: any) => (
                    <div key={p.id} className="flex items-center justify-between text-sm bg-muted/40 rounded-xl px-3 py-2">
                      <span className="text-muted-foreground">Due {fmtDate(p.dueDate)}</span>
                      <span className="font-medium text-foreground">{fmtNaira(p.amountDue)}</span>
                      <span className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${paymentTone[p.paymentStatus] || "bg-muted text-muted-foreground"}`}>
                        {p.paymentStatus}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Maintenance */}
      <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">Maintenance</h2>
        {maintenance.length === 0 ? (
          <p className="text-sm text-muted-foreground">No maintenance requests on this property.</p>
        ) : (
          <div className="space-y-2">
            {maintenance.map((m: any) => (
              <div key={m.id} className="flex items-center justify-between gap-3 bg-muted/40 rounded-xl px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{m.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {m.tenant?.name} · {fmtDate(m.createdAt)} · {m.priority}
                  </p>
                </div>
                <span className={`shrink-0 text-[11px] px-2 py-0.5 rounded-md font-medium ${
                  m.status === "Completed"
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                    : m.status === "Cancelled"
                    ? "bg-muted text-muted-foreground"
                    : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                }`}>
                  {m.status === "InProgress" ? "In Progress" : m.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Lease history */}
      {pastLeases?.length > 0 && (
        <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">Lease history</h2>
          <div className="space-y-2">
            {pastLeases.map((l: any) => (
              <div key={l.id} className="flex items-center justify-between gap-3 text-sm bg-muted/40 rounded-xl px-3 py-2.5">
                <span className="text-foreground font-medium truncate">{l.tenant?.name}</span>
                <span className="text-muted-foreground">{fmtDate(l.startDate)} — {fmtDate(l.endDate)}</span>
                <span className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${leaseTone[l.leaseStatus] || "bg-muted text-muted-foreground"}`}>
                  {l.leaseStatus}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
