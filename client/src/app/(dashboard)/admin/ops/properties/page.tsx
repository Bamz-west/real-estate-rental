"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useGetOpsPropertiesQuery } from "@/state/api";
import { Building, MapPin, FileText, ScrollText, Wrench, ArrowRight } from "lucide-react";
import { OpsToolbar, OpsPagination, OpsLoading, OpsEmpty, Badge, statusTone, fmtNaira } from "@/components/ops/primitives";

export default function OpsPropertiesPage() {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const { data, isFetching } = useGetOpsPropertiesQuery({ q, page, pageSize });
  const onSearch = (v: string) => { setQ(v); setPage(1); };

  return (
    <div className="space-y-4">
      <OpsToolbar q={q} onQ={onSearch} placeholder="Search property, city or landlord…" />

      {isFetching && !data ? (
        <OpsLoading />
      ) : !data || data.data.length === 0 ? (
        <OpsEmpty icon={Building} label="No managed properties match your search." />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.data.map((p: any) => (
              <Link
                key={p.id}
                href={`/admin/ops/properties/${p.id}`}
                className="group bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden hover:shadow-md hover:border-primary-200 transition-all"
              >
                <div className="relative h-32 bg-muted">
                  {p.photoUrls?.[0] ? (
                    <Image src={p.photoUrls[0]} alt={p.name} fill className="object-cover" sizes="(max-width:768px) 100vw, 33vw" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center"><Building className="w-8 h-8 text-muted-foreground/40" /></div>
                  )}
                  <div className="absolute top-2 right-2"><Badge tone={statusTone(p.status)}>{p.status}</Badge></div>
                </div>
                <div className="p-4 space-y-2.5">
                  <div>
                    <p className="font-semibold text-foreground truncate">{p.name}</p>
                    <p className="flex items-center gap-1 text-xs text-muted-foreground truncate">
                      <MapPin className="w-3 h-3" />{p.location?.city}{p.location?.state ? `, ${p.location.state}` : ""}
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {fmtNaira(p.pricePerMonth)}/mo · {p.beds} bd · {p.totalUnits} unit{p.totalUnits === 1 ? "" : "s"}
                  </p>
                  {p.landlord?.name && (
                    <p className="text-xs text-muted-foreground truncate">Owner: {p.landlord.name}</p>
                  )}
                  <div className="flex items-center gap-3 pt-1 text-xs">
                    <Stat icon={FileText} value={p.stats.pendingApplications} tone="text-amber-600" label="apps" />
                    <Stat icon={ScrollText} value={p.stats.activeLeases} tone="text-emerald-600" label="leases" />
                    <Stat icon={Wrench} value={p.stats.openMaintenance} tone="text-blue-600" label="maint" />
                    <ArrowRight className="w-4 h-4 text-muted-foreground ml-auto group-hover:translate-x-0.5 transition-transform" />
                  </div>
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
