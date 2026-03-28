"use client";

import Card from "@/components/Card";
import Header from "@/components/Header";
import Loading from "@/components/Loading";
import { useGetAuthUserQuery, useGetManagerPropertiesQuery, useGetMySubscriptionQuery } from "@/state/api";
import { Building } from "lucide-react";
import { cn } from "@/lib/utils";
import Link from "next/link";

const Properties = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const {
    data: managerProperties,
    isLoading,
    error
  } = useGetManagerPropertiesQuery(
    authUser?.cognitoInfo?.userId || "",
    { skip: !authUser?.cognitoInfo?.userId }
  );
  const { data: subscription } = useGetMySubscriptionQuery();

  if (isLoading) return <Loading />;

  if (error) return <div>Error Loading Manager Properties</div>

  const listingCount = managerProperties?.length || 0;
  const listingLimit = subscription?.tierConfig?.listingLimit || 5;
  const currentPlan = subscription?.plan || "Free";
  const usagePercent = Math.min((listingCount / listingLimit) * 100, 100);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <Header
        title="My Properties"
        subTitle="View and manage your property listings"
      />

      {/* Listing Usage Bar */}
      <div className="mb-6 flex items-center gap-4">
        <div className="flex-1 max-w-xs">
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="text-muted-foreground">
              {listingCount} / {listingLimit >= 999999 ? "∞" : listingLimit} listings
            </span>
            <span className="text-muted-foreground">{currentPlan} plan</span>
          </div>
          <div className="h-1.5 bg-muted rounded-full overflow-hidden">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                usagePercent >= 90 ? "bg-red-500" : usagePercent >= 70 ? "bg-amber-500" : "bg-primary"
              )}
              style={{ width: `${Math.min(usagePercent, 100)}%` }}
            />
          </div>
        </div>
        {usagePercent >= 80 && (
          <Link href="/managers/subscription" className="text-xs text-primary hover:underline font-medium">
            Upgrade plan
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {managerProperties?.map((property) => (
          <Card
            key={property.id}
            property={property}
            isFavorite={false}
            onFavoriteToggle={() => {}}
            showFavoriteButton={false}
            propertyLink={`/managers/properties/${property.id}`}
          />
        ))}
      </div>

      {(!managerProperties || managerProperties.length === 0) && (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <Building className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No properties yet</p>
          <p className="text-muted-foreground/60 text-xs mt-1">Properties you manage will appear here</p>
        </div>
      )}
    </div>
  );
}

export default Properties;
