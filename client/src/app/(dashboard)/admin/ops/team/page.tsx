"use client";

import { useState } from "react";
import Link from "next/link";
import RequireAdminTier from "@/components/RequireAdminTier";
import { useGetOpsAgentsOverviewQuery } from "@/state/api";
import { Badge, OpsEmpty, OpsLoading, fmtNaira } from "@/components/ops/primitives";
import { Users, ChevronRight } from "lucide-react";

const WINDOWS = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "12 months" },
];

const timeAgo = (d: string | null) => {
  if (!d) return "—";
  const h = (Date.now() - new Date(d).getTime()) / 3_600_000;
  if (h < 1) return "just now";
  if (h < 24) return `${Math.floor(h)}h ago`;
  return `${Math.floor(h / 24)}d ago`;
};

export default function OpsTeamPage() {
  const [days, setDays] = useState(30);
  const { data, isLoading } = useGetOpsAgentsOverviewQuery({ days });

  return (
    <RequireAdminTier allowed={["SuperAdmin", "Admin"]}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-foreground">Ops team</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Each agent&apos;s book, the money it moves, and their recorded activity.
              Revenue figures come from the ledger, per property in the agent&apos;s book.
            </p>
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

        {isLoading && <OpsLoading />}

        {!isLoading && (!data || data.agents.length === 0) && (
          <OpsEmpty icon={Users} label="No ops agents yet — assign a landlord book to an admin to see them here." />
        )}

        {!isLoading && data && data.agents.length > 0 && (
          <div className="bg-card rounded-2xl border border-border/50 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/50 text-left text-xs text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Agent</th>
                    <th className="px-4 py-3 font-medium">Book</th>
                    <th className="px-4 py-3 font-medium text-right">Active leases</th>
                    <th className="px-4 py-3 font-medium text-right">Rent collected</th>
                    <th className="px-4 py-3 font-medium text-right">Havyn revenue</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                    <th className="px-4 py-3 font-medium text-right">Last active</th>
                    <th className="px-2 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {data.agents.map((a: any) => (
                    <tr key={a.id} className="border-b border-border/40 last:border-0 hover:bg-accent/40 transition-colors">
                      <td className="px-4 py-3">
                        <Link href={`/admin/ops/team/${a.id}`} className="block">
                          <span className="font-medium text-foreground">{a.name}</span>
                          <span className="block text-xs text-muted-foreground">{a.email}</span>
                        </Link>
                        <div className="flex gap-1.5 mt-1">
                          <Badge tone={a.role === "PropertyOps" ? "blue" : "violet"}>{a.role}</Badge>
                          {!a.isActive && <Badge tone="rose">Inactive</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                        {a.landlords} landlord{a.landlords !== 1 ? "s" : ""} · {a.properties} propert{a.properties !== 1 ? "ies" : "y"}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{a.activeLeases}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium">{fmtNaira(a.grossRentNaira)}</td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-primary-700 dark:text-primary-300">{fmtNaira(a.havynRevenueNaira)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{a.actions}</td>
                      <td className="px-4 py-3 text-right text-muted-foreground whitespace-nowrap">{timeAgo(a.lastActionAt)}</td>
                      <td className="px-2 py-3">
                        <Link href={`/admin/ops/team/${a.id}`} aria-label={`View ${a.name}`}>
                          <ChevronRight className="w-4 h-4 text-muted-foreground" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </RequireAdminTier>
  );
}
