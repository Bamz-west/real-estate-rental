"use client";

import Header from "@/components/Header";
import { useGetAuthUserQuery, useGetLandlordPropertiesQuery } from "@/state/api";
import { ShieldCheck, Building, CheckCircle2, Headset, FileText, Wrench } from "lucide-react";

const LandlordManagementPage = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const cognitoId = authUser?.cognitoInfo?.userId;
  const { data: properties, isLoading } = useGetLandlordPropertiesQuery(cognitoId!, {
    skip: !cognitoId,
  });

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <Header title="Property Management" subTitle="Your properties are professionally managed by Havyn" />

      {/* Havyn manages everything */}
      <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-primary-50 dark:bg-primary-950/40 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-primary-700 dark:text-primary-300" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
              Havyn Property Management
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                <CheckCircle2 className="w-3.5 h-3.5" /> Verified agent
              </span>
            </h3>
            <p className="text-sm text-muted-foreground mt-1">
              Every property you list is managed end-to-end by Havyn as your agent — you don&apos;t
              need to assign or manage agents yourself. We handle tenant screening, lease signing,
              rent collection and maintenance, and pay your rent directly to you.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-5">
          {[
            { icon: FileText, title: "Applications & leases", body: "We vet tenants and handle signing." },
            { icon: Wrench, title: "Maintenance", body: "Requests are triaged and resolved for you." },
            { icon: Headset, title: "Support", body: "A dedicated team for you and your tenants." },
          ].map((f) => (
            <div key={f.title} className="rounded-xl border border-border/60 bg-muted/30 p-4">
              <f.icon className="w-5 h-5 text-primary-700 dark:text-primary-300 mb-2" />
              <p className="text-sm font-medium text-foreground">{f.title}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{f.body}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Their properties */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
          Your Managed Properties
        </h3>
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !properties || properties.length === 0 ? (
          <div className="bg-card rounded-2xl border border-border/50 p-12 text-center">
            <Building className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground text-sm">You haven&apos;t listed any properties yet.</p>
          </div>
        ) : (
          properties.map((p: any) => (
            <div
              key={p.id}
              className="bg-card rounded-2xl border border-border/50 shadow-sm p-5 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Building className="w-5 h-5 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="font-medium text-foreground truncate">{p.name}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {p.location?.address || p.location?.city || ""}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-300 shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" /> Managed by Havyn
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default LandlordManagementPage;
