"use client";

import Card from "@/components/Card";
import Header from "@/components/Header";
import Loading from "@/components/Loading";
import { useGetAuthUserQuery, useGetCurrentResidencesQuery, useGetTenantQuery } from "@/state/api";
import { Home } from "lucide-react";

const Residences = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const { data: tenant } = useGetTenantQuery(
    authUser?.cognitoInfo.userId || "",
    {
      skip: !authUser?.cognitoInfo?.userId
    }
  );
  const {
    data: currentResidences,
    isLoading,
    error
  } = useGetCurrentResidencesQuery(
    authUser?.cognitoInfo.userId || "",
    { skip: !authUser?.cognitoInfo.userId }
  );

  if (isLoading) return <Loading />;

  if (error) return <div>Error Loading Current Residences</div>

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <Header
        title="Current Residences"
        subTitle="View and manage your current living spaces"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {currentResidences?.map((property) => (
          <Card
            key={property.id}
            property={property}
            isFavorite={tenant?.favorites.includes(property.id) || false}
            onFavoriteToggle={() => {}}
            showFavoriteButton={false}
            propertyLink={`/search/${property.id}`}
          />
        ))}
      </div>

      {(!currentResidences || currentResidences.length === 0) && (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <Home className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No current residences</p>
          <p className="text-muted-foreground text-xs mt-1">Properties you&apos;re renting will appear here</p>
        </div>
      )}
    </div>
  );
}

export default Residences;
