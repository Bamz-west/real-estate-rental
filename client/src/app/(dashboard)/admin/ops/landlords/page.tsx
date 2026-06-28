"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  useGetOpsLandlordsQuery,
  useGetOpsAgentsQuery,
  useAssignOpsLandlordMutation,
  useGetAuthUserQuery,
} from "@/state/api";
import { AdminTier } from "@/lib/adminTiers";
import { Building, ScrollText, Wrench, ArrowRight, ShieldCheck, Mail, User, UserCheck } from "lucide-react";
import { OpsToolbar, OpsPagination, OpsLoading, OpsEmpty } from "@/components/ops/primitives";

type AssignmentFilter = "" | "mine" | "unassigned";

export default function OpsLandlordsPage() {
  const [q, setQ] = useState("");
  const [assignment, setAssignment] = useState<AssignmentFilter>("");
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const { data: authUser } = useGetAuthUserQuery();
  const tier = (authUser?.userInfo as { role?: AdminTier } | undefined)?.role;
  const isAdmin = tier === "SuperAdmin" || tier === "Admin";

  const { data, isFetching } = useGetOpsLandlordsQuery({
    q,
    page,
    pageSize,
    assignment: assignment || undefined,
  });
  // Agent roster only matters to admins who can (re)assign.
  const { data: agentsData } = useGetOpsAgentsQuery(undefined, { skip: !isAdmin });
  const [assign] = useAssignOpsLandlordMutation();

  const onSearch = (v: string) => { setQ(v); setPage(1); };
  const agents = agentsData?.data || [];

  const FILTERS: { key: AssignmentFilter; label: string }[] = [
    { key: "", label: "All" },
    { key: "mine", label: "My book" },
    { key: "unassigned", label: "Unassigned" },
  ];

  return (
    <div className="space-y-4">
      <OpsToolbar q={q} onQ={onSearch} placeholder="Search landlord by name or email…" />

      {/* Assignment scope filter — admin triage only. PropertyOps agents always
          see exactly their own book, so the filter would be a no-op for them. */}
      {isAdmin && (
        <div className="flex gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key || "all"}
              onClick={() => { setAssignment(f.key); setPage(1); }}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                assignment === f.key
                  ? "border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-950/20 dark:text-primary-400"
                  : "border-border/50 bg-card hover:border-border text-muted-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {isFetching && !data ? (
        <OpsLoading />
      ) : !data || data.data.length === 0 ? (
        <OpsEmpty icon={User} label="No landlords match this view." />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.data.map((l: any) => (
              <Link
                key={l.cognitoId}
                href={`/admin/ops/landlords/${l.cognitoId}`}
                className="group bg-card rounded-2xl border border-border/50 shadow-sm p-5 hover:shadow-md hover:border-primary-200 transition-all flex flex-col"
              >
                <div className="flex items-center gap-3">
                  <div className="relative w-11 h-11 rounded-full bg-muted overflow-hidden shrink-0 flex items-center justify-center">
                    {l.profileImageUrl ? (
                      <Image src={l.profileImageUrl} alt={l.name} fill className="object-cover" sizes="44px" />
                    ) : (
                      <span className="text-sm font-semibold text-muted-foreground">{(l.name || "?").charAt(0)}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="font-semibold text-foreground truncate">{l.name}</p>
                      {l.isVerified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                    </div>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground truncate">
                      <Mail className="w-3 h-3" />{l.email}
                    </p>
                  </div>
                </div>

                {/* Assignment row */}
                <div className="mt-3 flex items-center gap-1.5 text-xs">
                  <UserCheck className={`w-3.5 h-3.5 ${l.assignedOpsAgent ? "text-violet-600" : "text-muted-foreground"}`} />
                  <span className={l.assignedOpsAgent ? "text-foreground font-medium" : "text-muted-foreground"}>
                    {l.assignedOpsAgent ? l.assignedOpsAgent.name : "Unassigned"}
                  </span>
                </div>

                <div className="flex items-center justify-between mt-3 pt-3 border-t border-border/50">
                  <div className="flex items-center gap-3 text-xs">
                    <Stat icon={Building} value={l.stats.managedProperties} tone="text-primary-600" label="props" />
                    <Stat icon={ScrollText} value={l.stats.activeLeases} tone="text-emerald-600" label="leases" />
                    <Stat icon={Wrench} value={l.stats.openMaintenance} tone="text-blue-600" label="maint" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                </div>

                {/* Admin-only assign control. preventDefault stops the card link. */}
                {isAdmin && (
                  <div
                    className="mt-3"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  >
                    <select
                      value={l.assignedOpsAgentId ?? ""}
                      onChange={(e) => {
                        const v = e.target.value;
                        const opsAgentId = v === "" ? null : v === "auto" ? "auto" : Number(v);
                        assign({ cognitoId: l.cognitoId, opsAgentId });
                      }}
                      className="w-full px-2 py-1.5 rounded-lg border border-border bg-card text-xs text-foreground"
                    >
                      <option value="">Unassigned</option>
                      <option value="auto">Auto (least-loaded)</option>
                      {agents.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.assignedLandlords})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </Link>
            ))}
          </div>
          <OpsPagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function Stat({ icon: Icon, value, tone, label }: { icon: any; value: number; tone: string; label: string }) {
  return (
    <span className={`flex items-center gap-1 ${value > 0 ? tone : "text-muted-foreground"}`}>
      <Icon className="w-3.5 h-3.5" />
      <span className="font-semibold tabular-nums">{value}</span>
      <span className="text-muted-foreground">{label}</span>
    </span>
  );
}
