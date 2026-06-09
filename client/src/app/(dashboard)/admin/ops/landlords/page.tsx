"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useGetOpsLandlordsQuery } from "@/state/api";
import { Building, ScrollText, Wrench, ArrowRight, ShieldCheck, Mail, Phone, User } from "lucide-react";
import { OpsToolbar, OpsPagination, OpsLoading, OpsEmpty, Badge } from "@/components/ops/primitives";

export default function OpsLandlordsPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const { data, isFetching } = useGetOpsLandlordsQuery({ q, page, pageSize });
  const onSearch = (v: string) => { setQ(v); setPage(1); };

  return (
    <div className="space-y-4">
      <OpsToolbar q={q} onQ={onSearch} placeholder="Search landlord by name or email…" />

      {isFetching && !data ? (
        <OpsLoading />
      ) : !data || data.data.length === 0 ? (
        <OpsEmpty icon={User} label="No landlords with Havyn-managed properties." />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.data.map((l: any) => (
              <Link
                key={l.cognitoId}
                href={`/admin/ops/landlords/${l.cognitoId}`}
                className="group bg-card rounded-2xl border border-border/50 shadow-sm p-5 hover:shadow-md hover:border-primary-200 transition-all"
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

                <div className="flex items-center justify-between mt-4 pt-3 border-t border-border/50">
                  <div className="flex items-center gap-3 text-xs">
                    <Stat icon={Building} value={l.stats.managedProperties} tone="text-primary-600" label="props" />
                    <Stat icon={ScrollText} value={l.stats.activeLeases} tone="text-emerald-600" label="leases" />
                    <Stat icon={Wrench} value={l.stats.openMaintenance} tone="text-blue-600" label="maint" />
                  </div>
                  <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                </div>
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
