"use client";

import { useState } from "react";
import Card from "@/components/Card";
import CardCompact from "@/components/CardCompact";
import { useAddFavoritePropertyMutation, useGetAuthUserQuery, useGetPropertiesQuery, useGetTenantQuery, useRemoveFavoritePropertyMutation } from "@/state/api";
import { useAppSelector } from "@/state/redux";
import { Property } from "@/types/prismaTypes";
import { SearchX, ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import { PropertyListSkeleton } from "@/components/Skeleton";
import { useAppDispatch } from "@/state/redux";
import { setFilters } from "@/state";

const Listings = () => {
    const { data: authUser } = useGetAuthUserQuery();
    const { data: tenant } = useGetTenantQuery(
        authUser?.cognitoInfo.userId || "",
        {
            skip: !authUser?.cognitoInfo?.userId || authUser?.userRole !== "tenant"
        }
    );
    const [addFavorite] = useAddFavoritePropertyMutation();
    const [removeFavorite] = useRemoveFavoritePropertyMutation();
    const dispatch = useAppDispatch();

    const viewMode = useAppSelector((state) => state.global.viewMode);
    const filters = useAppSelector((state) => state.global.filters);
    const [currentPage, setCurrentPage] = useState(1);

    const { data, isLoading, isError } = useGetPropertiesQuery({
        ...filters,
        page: currentPage,
        limit: 12,
    });

    const properties = data?.properties ?? [];
    const pagination = data?.pagination;
    const nearbyCities = data?.nearbyCities;
    const searchRadiusKm = data?.searchRadiusKm;

    const handleCitySuggestionClick = async (city: string) => {
        // Geocode the city via Mapbox to get coordinates
        const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;
        try {
            const res = await fetch(
                `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(city + ", Nigeria")}.json?access_token=${token}&limit=1&country=ng`
            );
            const json = await res.json();
            const feature = json.features?.[0];
            if (feature) {
                dispatch(setFilters({
                    location: feature.place_name || city,
                    coordinates: feature.center as [number, number],
                }));
                setCurrentPage(1);
            }
        } catch {
            // Fallback: just set the location name
            dispatch(setFilters({ location: city }));
        }
    };

    const handleFavoriteToggle = async (propertyId: number) => {
        if (!authUser) return;

        const isFavorite = tenant?.favorites.some((fav: Property) => fav.id === propertyId);

        if (isFavorite) {
            await removeFavorite({
                cognitoId: authUser.cognitoInfo.userId,
                propertyId
            });
        } else {
            await addFavorite({
                cognitoId: authUser.cognitoInfo.userId,
                propertyId
            });
        }
    };

    const handlePageChange = (page: number) => {
        setCurrentPage(page);
        // Scroll to top of listings
        const el = document.querySelector('[data-listings]');
        el?.scrollTo({ top: 0, behavior: 'smooth' });
    };

    // Reset to page 1 when filters change (handled by key on parent or useEffect)
    // We rely on RTK Query cache keys which include the page

    if (isLoading) return (
        <div className="w-full px-4 py-6">
            <PropertyListSkeleton count={6} />
        </div>
    );

    if (isError) return (
        <div className="w-full flex items-center justify-center py-20">
            <div className="text-center space-y-2">
                <p className="text-sm text-red-500 font-medium">Something went wrong</p>
                <p className="text-xs text-muted-foreground">Please try adjusting your filters or refresh the page.</p>
            </div>
        </div>
    );

    return (
        <div className="w-full" data-listings>
            <div className="px-4 pt-2">
                <h3 className="text-sm font-bold">
                    {pagination?.total ?? properties.length}{" "}
                    <span className="text-muted-foreground font-normal">
                        {(pagination?.total ?? properties.length) === 1 ? "Place" : "Places"} in {filters.location}
                    </span>
                </h3>
                {searchRadiusKm && properties.length > 0 && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                        Closest first, within {searchRadiusKm}km of {filters.location.split(",")[0]}
                    </p>
                )}
            </div>

            {properties.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
                    <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mb-4">
                        <SearchX className="w-7 h-7 text-muted-foreground" />
                    </div>
                    <h4 className="font-semibold text-foreground mb-1">
                        No properties in {filters.location.split(",")[0]}
                    </h4>
                    <p className="text-sm text-muted-foreground max-w-xs">
                        We don&apos;t have listings in this area yet. Try adjusting your filters or exploring a nearby location.
                    </p>

                    {nearbyCities && nearbyCities.length > 0 && (
                        <div className="mt-6 w-full max-w-sm">
                            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-3">
                                Explore nearby
                            </p>
                            <div className="flex flex-wrap justify-center gap-2">
                                {nearbyCities.map((city) => (
                                    <button
                                        key={city}
                                        onClick={() => handleCitySuggestionClick(city)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-sm font-medium hover:bg-primary/20 transition-colors"
                                    >
                                        <MapPin className="w-3 h-3" />
                                        {city}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            ) : (
                <>
                    <div className="p-4 flex flex-col gap-4">
                        {properties.map((property) =>
                            viewMode === "grid" ? (
                                <Card
                                    key={property.id}
                                    property={property}
                                    isFavorite={
                                        tenant?.favorites?.some(
                                            (fav: Property) => fav.id === property.id
                                        ) || false
                                    }
                                    onFavoriteToggle={() => handleFavoriteToggle(property.id)}
                                    showFavoriteButton={!!authUser}
                                    propertyLink={`/search/${property.id}`}
                                />
                            ) : (
                                <CardCompact
                                    key={property.id}
                                    property={property}
                                    isFavorite={
                                        tenant?.favorites?.some(
                                            (fav: Property) => fav.id === property.id
                                        ) || false
                                    }
                                    onFavoriteToggle={() => handleFavoriteToggle(property.id)}
                                    showFavoriteButton={!!authUser}
                                    propertyLink={`/search/${property.id}`}
                                />
                            )
                        )}
                    </div>

                    {/* Pagination */}
                    {pagination && pagination.totalPages > 1 && (
                        <div className="flex items-center justify-center gap-1.5 px-4 py-4 border-t border-border/30">
                            <button
                                onClick={() => handlePageChange(currentPage - 1)}
                                disabled={currentPage <= 1}
                                className="p-2 rounded-lg hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>

                            {generatePageNumbers(currentPage, pagination.totalPages).map((page, i) =>
                                page === "..." ? (
                                    <span key={`dots-${i}`} className="px-2 text-xs text-muted-foreground">
                                        ...
                                    </span>
                                ) : (
                                    <button
                                        key={page}
                                        onClick={() => handlePageChange(page as number)}
                                        className={`min-w-[32px] h-8 rounded-lg text-sm font-medium transition-colors ${
                                            currentPage === page
                                                ? "bg-primary text-primary-foreground"
                                                : "hover:bg-muted text-muted-foreground"
                                        }`}
                                    >
                                        {page}
                                    </button>
                                )
                            )}

                            <button
                                onClick={() => handlePageChange(currentPage + 1)}
                                disabled={currentPage >= pagination.totalPages}
                                className="p-2 rounded-lg hover:bg-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

function generatePageNumbers(current: number, total: number): (number | string)[] {
    if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);

    const pages: (number | string)[] = [1];

    if (current > 3) pages.push("...");

    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);

    for (let i = start; i <= end; i++) pages.push(i);

    if (current < total - 2) pages.push("...");

    pages.push(total);
    return pages;
}

export default Listings;
