"use client";

import { useState } from "react";
import Card from "@/components/Card";
import CardCompact from "@/components/CardCompact";
import { useAddFavoritePropertyMutation, useGetAuthUserQuery, useGetPropertiesQuery, useGetTenantQuery, useRemoveFavoritePropertyMutation } from "@/state/api";
import { useAppSelector } from "@/state/redux";
import { Property } from "@/types/prismaTypes";
import { SearchX, ChevronLeft, ChevronRight } from "lucide-react";
import { PropertyListSkeleton } from "@/components/Skeleton";

const Listings = () => {
    const { data: authUser } = useGetAuthUserQuery();
    const { data: tenant } = useGetTenantQuery(
        authUser?.cognitoInfo.userId || "",
        {
            skip: !authUser?.cognitoInfo?.userId
        }
    );
    const [addFavorite] = useAddFavoritePropertyMutation();
    const [removeFavorite] = useRemoveFavoritePropertyMutation();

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
            <h3 className="text-sm px-4 pt-2 font-bold">
                {pagination?.total ?? properties.length}{" "}
                <span className="text-muted-foreground font-normal">
                    {(pagination?.total ?? properties.length) === 1 ? "Place" : "Places"} in {filters.location}
                </span>
            </h3>

            {properties.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
                    <div className="w-14 h-14 rounded-full bg-muted flex items-center justify-center mb-4">
                        <SearchX className="w-7 h-7 text-muted-foreground" />
                    </div>
                    <h4 className="font-semibold text-foreground mb-1">No properties found</h4>
                    <p className="text-sm text-muted-foreground max-w-xs">
                        We couldn&apos;t find any properties matching your filters. Try adjusting your search criteria or broadening your location.
                    </p>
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
