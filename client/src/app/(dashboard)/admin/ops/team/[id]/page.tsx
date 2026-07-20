"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import RequireAdminTier from "@/components/RequireAdminTier";
import { useGetOpsAgentDetailQuery } from "@/state/api";
import { Badge, OpsEmpty, OpsLoading, fmtNaira, statusTone } from "@/components/ops/primitives";
import { ArrowLeft, Users, ScrollText, Wrench, RefreshCw } from "lucide-react";

const WINDOWS = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "12 months" },
];

// Ledger enum → readable label
const LEDGER_LABELS: Record<string, string> = {
  RevenueRentCommission: "Rent commission",
  RevenueApplicationFee: "Application fees",
  RevenueLegalFee: "Legal fees",
  RevenueServiceFee: "Service fees",
  RevenueAgencyFee: "Agency fees",
  RevenueBookingCommission: "Booking commission",
  RevenueLatePenalty: "Late penalties",
  RevenueListingPromotion: "Listing promotion",
  RevenueSubscription: "Subscriptions",
};

const fmtWhen = (d: string) =>
  new Date(d).toLocaleString("en-NG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function OpsAgentDetailPage() {
  const params = useParams();
  const id = Number(params.id);
  const [days, setDays] = useState(30);
  const { data, isLoading } = useGetOpsAgentDetailQuery({ id, days });

  return (
    <RequireAdminTier allowed={["SuperAdmin", "Admin"]}>
      <div className="space-y-6">
        <Link
          href="/admin/ops/team"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Ops team
        </Link>

        {isLoading && <OpsLoading />}

        {!isLoading && !data && <OpsEmpty icon={Users} label="Agent not found." />}

        {!isLoading && data && (
          <>
            {/* Header */}
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="flex items-center gap-2.5">
                  <h2 className="text-xl font-bold text-foreground">{data.agent.name}</h2>
                  <Badge tone={data.agent.role === "PropertyOps" ? "blue" : "violet"}>{data.agent.role}</Badge>
                  {!data.agent.isActive && <Badge tone="rose">Inactive</Badge>}
                </div>
                <p className="text-sm text-muted-foreground mt-1">{data.agent.email}</p>
              </div>
              <div className="flex rounded-lg border border-border/60 overflow-hidden">
                {WINDOWS.map((w) => (
                  <button
                    key={w.days}
                    onClick={() => setDays(w.days)}
                    className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                      days === w.days
                        ? "bg-primary-700 text-white"
                        : "bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Revenue + queue summary */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
              {[
                { label: `Rent collected (${days}d)`, value: fmtNaira(data.revenue.grossRentNaira) },
                { label: `Havyn revenue (${days}d)`, value: fmtNaira(data.revenue.havynRevenueNaira) },
                { label: "Awaiting countersign", value: data.queues.awaitingCountersign, icon: ScrollText },
                { label: "Open maintenance", value: data.queues.openMaintenance, icon: Wrench },
                { label: "Renewal requests", value: data.queues.pendingRenewals, icon: RefreshCw },
              ].map((c) => (
                <div key={c.label} className="bg-card rounded-2xl border border-border/50 p-4">
                  <p className="text-xs text-muted-foreground">{c.label}</p>
                  <p className="text-xl font-bold text-foreground mt-1 tabular-nums">{c.value}</p>
                </div>
              ))}
            </div>

            <div className="grid lg:grid-cols-2 gap-6">
              {/* Revenue by type */}
              <div className="bg-card rounded-2xl border border-border/50 p-5">
                <h3 className="text-sm font-semibold text-foreground mb-3">Havyn revenue by source</h3>
                {data.revenue.byType.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No ledger revenue in this window.</p>
                ) : (
                  <div className="space-y-2">
                    {data.revenue.byType
                      .slice()
                      .sort((a: any, b: any) => b.amountNaira - a.amountNaira)
                      .map((r: any) => (
                        <div key={r.type} className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">{LEDGER_LABELS[r.type] ?? r.type}</span>
                          <span className="font-medium tabular-nums">{fmtNaira(r.amountNaira)}</span>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Landlord book */}
              <div className="bg-card rounded-2xl border border-border/50 p-5">
                <h3 className="text-sm font-semibold text-foreground mb-3">
                  Landlord book ({data.landlords.length})
                </h3>
                {data.landlords.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No landlords assigned.</p>
                ) : (
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {data.landlords.map((l: any) => (
                      <div key={l.cognitoId} className="flex items-center justify-between text-sm">
                        <div className="min-w-0">
                          <p className="font-medium text-foreground truncate">{l.name}</p>
                          <p className="text-xs text-muted-foreground truncate">{l.email}</p>
                        </div>
                        <span className="text-xs text-muted-foreground whitespace-nowrap ml-3">
                          {l.properties} propert{l.properties !== 1 ? "ies" : "y"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Properties */}
            <div className="bg-card rounded-2xl border border-border/50 overflow-hidden">
              <div className="px-5 pt-4 pb-2">
                <h3 className="text-sm font-semibold text-foreground">
                  Properties in book ({data.properties.length})
                </h3>
              </div>
              {data.properties.length === 0 ? (
                <p className="text-sm text-muted-foreground px-5 pb-5">None yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border/50 text-left text-xs text-muted-foreground">
                        <th className="px-5 py-2.5 font-medium">Property</th>
                        <th className="px-5 py-2.5 font-medium">City</th>
                        <th className="px-5 py-2.5 font-medium">Status</th>
                        <th className="px-5 py-2.5 font-medium text-right">Active leases</th>
                        <th className="px-5 py-2.5 font-medium text-right">Revenue ({days}d)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.properties.map((p: any) => (
                        <tr key={p.id} className="border-b border-border/40 last:border-0 hover:bg-accent/40">
                          <td className="px-5 py-2.5">
                            <Link
                              href={`/admin/ops/properties/${p.id}`}
                              className="font-medium text-foreground hover:text-primary-700"
                            >
                              {p.name}
                            </Link>
                          </td>
                          <td className="px-5 py-2.5 text-muted-foreground">{p.city ?? "—"}</td>
                          <td className="px-5 py-2.5"><Badge tone={statusTone(p.status)}>{p.status}</Badge></td>
                          <td className="px-5 py-2.5 text-right tabular-nums">{p.activeLeases}</td>
                          <td className="px-5 py-2.5 text-right tabular-nums font-medium">{fmtNaira(p.revenueNaira)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Recent activity (audit trail) */}
            <div className="bg-card rounded-2xl border border-border/50 p-5">
              <h3 className="text-sm font-semibold text-foreground mb-3">Recent activity</h3>
              {data.recentActivity.length === 0 ? (
                <p className="text-sm text-muted-foreground">No audited actions recorded for this agent.</p>
              ) : (
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {data.recentActivity.map((e: any, i: number) => (
                    <div key={i} className="flex items-start justify-between gap-4 text-sm border-b border-border/30 last:border-0 pb-2.5 last:pb-0">
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">{e.action}</p>
                        <p className="text-xs text-muted-foreground">
                          {e.entityType} #{e.entityId}
                        </p>
                      </div>
                      <span className="text-xs text-muted-foreground whitespace-nowrap">{fmtWhen(e.eventTime)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </RequireAdminTier>
  );
}
