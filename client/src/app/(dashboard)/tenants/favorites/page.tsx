"use client";

import Card from "@/components/Card";
import Header from "@/components/Header";
import Loading from "@/components/Loading";
import { useGetAuthUserQuery, useGetPropertiesQuery, useGetTenantQuery } from "@/state/api";
import { Heart } from "lucide-react";

const Favorites = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const { data: tenant } = useGetTenantQuery(
    authUser?.cognitoInfo.userId || "",
    {
      skip: !authUser?.cognitoInfo?.userId
    }
  );
  const {
    data: propertiesData,
    isLoading,
    error
  } = useGetPropertiesQuery(
    { favoriteIds: tenant?.favorites?.map((fav: {id: number}) => fav.id)},
    { skip: !tenant?.favorites || tenant?.favorites.length === 0}
  );
  const favoritedProperties = propertiesData?.properties;

  if (isLoading) return <Loading />;

  if (error) return <div>Error Loading Favorites</div>

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      <Header
        title="Favorited Properties"
        subTitle="Browse and manage your saved property listings"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {favoritedProperties?.map((property) => (
          <Card
            key={property.id}
            property={property}
            isFavorite={true}
            onFavoriteToggle={() => {}}
            showFavoriteButton={false}
            propertyLink={`/search/${property.id}`}
          />
        ))}
      </div>

      {(!favoritedProperties || favoritedProperties.length === 0) && (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <Heart className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No favorited properties yet</p>
          <p className="text-muted-foreground text-xs mt-1">Properties you favorite will appear here</p>
        </div>
      )}
    </div>
  );
}

export default Favorites;
