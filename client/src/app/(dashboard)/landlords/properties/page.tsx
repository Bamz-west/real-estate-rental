"use client";

import Header from "@/components/Header";
import { useGetAuthUserQuery, useGetLandlordPropertiesQuery } from "@/state/api";
import { Building, MapPin } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

const LandlordPropertiesPage = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const cognitoId = authUser?.cognitoInfo?.userId;
  const { data: properties, isLoading } = useGetLandlordPropertiesQuery(
    cognitoId!,
    { skip: !cognitoId }
  );

  if (isLoading) {
    return (
      <div className="p-8">
        <div className="animate-pulse space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 bg-muted rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-8">
      <Header
        title="My Properties"
        subTitle="Properties you own on the platform"
      />

      {!properties || properties.length === 0 ? (
        <div className="mt-8 text-center py-16 bg-muted/50 rounded-xl">
          <Building className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">
            No properties linked to your account yet.
          </p>
          <p className="text-sm text-muted-foreground mt-1">
            Properties assigned to you by agents will appear here.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-4">
          {properties.map((property: any) => (
            <Link
              key={property.id}
              href={`/landlords/properties/${property.id}`}
              className="flex items-center gap-4 p-4 bg-card border border-border rounded-xl hover:shadow-md transition-shadow"
            >
              <div className="relative h-20 w-28 flex-shrink-0 rounded-lg overflow-hidden">
                {property.photoUrls?.[0] ? (
                  <Image
                    src={property.photoUrls[0]}
                    alt={property.name}
                    fill
                    className="object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-muted flex items-center justify-center">
                    <Building className="h-6 w-6 text-muted-foreground" />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-foreground truncate">
                  {property.name}
                </h3>
                <div className="flex items-center gap-1 text-sm text-muted-foreground mt-1">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>
                    {property.location?.address}, {property.location?.city}
                  </span>
                </div>
                <div className="flex items-center gap-3 mt-2">
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      property.status === "Live"
                        ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                        : property.status === "Draft"
                        ? "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                        : "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400"
                    }`}
                  >
                    {property.status}
                  </span>
                  {property.manager && (
                    <span className="text-xs text-muted-foreground">
                      Agent: {property.manager.name}
                    </span>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export default LandlordPropertiesPage;
