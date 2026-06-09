"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useGetOpsLandlordQuery, useGetOpsPropertiesQuery } from "@/state/api";
import {
  ArrowLeft, Building, MapPin, Mail, Phone, ShieldCheck, FileText, ScrollText, Wrench, ArrowRight, User,
} from "lucide-react";
import { OpsPagination, OpsLoading, OpsEmpty, Badge, statusTone, fmtNaira } from "@/components/ops/primitives";

export default function OpsLandlordDetail() {
  const params = useParams();
  const cognitoId = String(params.cognitoId);
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const { data, isLoading } = useGetOpsLandlordQuery(cognitoId);
  const { data: props, isFetching } = useGetOpsPropertiesQuery({ landlordCognitoId: cognitoId, page, pageSize });

  if (isLoading) return <OpsLoading />;
  if (!data?.landlord) return <OpsEmpty icon={User} label="Landlord not found." />;

  const l = data.landlord;
  const s = data.stats;

  return (
    <div className="space-y-6">
      <Link href="/admin/ops/landlords" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" /> Back to landlords
      </Link>

      {/* Landlord header */}
      <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="relative w-14 h-14 rounded-full bg-muted overflow-hidden shrink-0 flex items-center justify-center">
            {l.profileImageUrl ? (
              <Image src={l.profileImageUrl} alt={l.name} fill className="object-cover" sizes="56px" />
            ) : (
              <span className="text-lg font-semibold text-muted-foreground">{(l.name || "?").charAt(0)}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-foreground truncate">{l.name}</h2>
              {l.isVerified && <Badge tone="green"><ShieldCheck className="w-3 h-3 mr-1" /> Verified</Badge>}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground mt-1">
              {l.email && <span className="flex items-center gap-1"><Mail className="w-3.5 h-3.5" />{l.email}</span>}
              {l.phoneNumber && <span className="flex items-center gap-1"><Phone className="w-3.5 h-3.5" />{l.phoneNumber}</span>}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-5">
          <Mini label="Managed" value={s.managedProperties} />
          <Mini label="Live" value={s.liveListings} />
          <Mini label="Active leases" value={s.activeLeases} />
          <Mini label="Pending apps" value={s.pendingApplications} />
          <Mini label="Open maint." value={s.openMaintenance} />
        </div>
      </div>

      {/* Their properties */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Building className="w-4 h-4 text-muted-foreground" /> Properties
        </h3>
        {isFetching && !props ? (
          <OpsLoading />
        ) : !props || props.data.length === 0 ? (
          <OpsEmpty icon={Building} label="No managed properties for this landlord." />
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {props.data.map((p: any) => (
                <Link key={p.id} href={`/admin/ops/properties/${p.id}`}
                  className="group bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden hover:shadow-md hover:border-primary-200 transition-all">
                  <div className="relative h-32 bg-muted">
                    {p.photoUrls?.[0] ? (
                      <Image src={p.photoUrls[0]} alt={p.name} fill className="object-cover" sizes="(max-width:768px) 100vw, 33vw" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center"><Building className="w-8 h-8 text-muted-foreground/40" /></div>
                    )}
                    <div className="absolute top-2 right-2"><Badge tone={statusTone(p.status)}>{p.status}</Badge></div>
                  </div>
                  <div className="p-4 space-y-2">
                    <div>
                      <p className="font-semibold text-foreground truncate">{p.name}</p>
                      <p className="flex items-center gap-1 text-xs text-muted-foreground truncate">
                        <MapPin className="w-3 h-3" />{p.location?.city}
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">{fmtNaira(p.pricePerMonth)}/mo · {p.beds} bd · {p.totalUnits} unit{p.totalUnits === 1 ? "" : "s"}</p>
                    <div className="flex items-center gap-3 pt-1 text-xs">
                      <span className="flex items-center gap-1 text-amber-600"><FileText className="w-3.5 h-3.5" /><span className="font-semibold">{p.stats.pendingApplications}</span></span>
                      <span className="flex items-center gap-1 text-emerald-600"><ScrollText className="w-3.5 h-3.5" /><span className="font-semibold">{p.stats.activeLeases}</span></span>
                      <span className="flex items-center gap-1 text-blue-600"><Wrench className="w-3.5 h-3.5" /><span className="font-semibold">{p.stats.openMaintenance}</span></span>
                      <ArrowRight className="w-4 h-4 text-muted-foreground ml-auto group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
            <OpsPagination page={page} pageSize={pageSize} total={props.total} onPage={setPage} />
          </>
        )}
      </div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-muted/40 rounded-xl p-3 text-center">
      <p className="text-lg font-bold text-foreground leading-none">{value}</p>
      <p className="text-[11px] text-muted-foreground mt-1">{label}</p>
    </div>
  );
}
