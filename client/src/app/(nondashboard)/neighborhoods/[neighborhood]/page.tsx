"use client";

import { useParams } from "next/navigation";
import { useGetNeighborhoodGuideQuery } from "@/state/api";
import { formatNaira } from "@/lib/utils";
import { PropertyTypeLabels } from "@/lib/constants";
import { MapPin, Building, TrendingUp, ArrowUpDown, Home, Search } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

const StatCard = ({ label, value, icon: Icon, color }: { label: string; value: string; icon: any; color: string }) => (
  <div className="bg-card border border-border rounded-xl p-5">
    <div className="flex items-center gap-2 mb-2">
      <div className={`p-1.5 rounded-lg ${color}`}>
        <Icon className="w-4 h-4" />
      </div>
      <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</span>
    </div>
    <p className="text-xl font-bold text-foreground">{value}</p>
  </div>
);

const NeighborhoodGuidePage = () => {
  const params = useParams();
  const neighborhood = decodeURIComponent(params.neighborhood as string);
  const { data, isLoading, isError } = useGetNeighborhoodGuideQuery(neighborhood);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-7 h-7 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">Loading neighborhood guide...</p>
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-sm text-red-500">Failed to load guide. Please try again.</p>
      </div>
    );
  }

  const { stats, propertyTypes, guide } = data;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-6 py-10">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-sm text-muted-foreground mb-6">
          <Link href="/neighborhoods" className="hover:text-foreground transition-colors">Neighborhoods</Link>
          <span>/</span>
          <span className="text-foreground font-medium">{neighborhood}</span>
        </div>

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <MapPin className="w-6 h-6 text-primary" />
            <h1 className="text-2xl font-bold text-foreground">{neighborhood}, Lagos</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Rental guide and market insights for {neighborhood}
          </p>
        </div>

        {/* Stats */}
        {stats.listingCount > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
            <StatCard
              label="Listings"
              value={stats.listingCount.toLocaleString()}
              icon={Building}
              color="bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400"
            />
            <StatCard
              label="Avg Rent"
              value={formatNaira(stats.avgPrice)}
              icon={TrendingUp}
              color="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
            />
            <StatCard
              label="Price Range"
              value={`${formatNaira(stats.minPrice)} – ${formatNaira(stats.maxPrice)}`}
              icon={ArrowUpDown}
              color="bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400"
            />
            <StatCard
              label="Avg Size"
              value={`${stats.avgSqm || "—"} sqm`}
              icon={Home}
              color="bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400"
            />
          </div>
        )}

        {/* AI Guide */}
        {guide && (
          <div className="bg-card border border-border rounded-xl p-6 mb-8">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">About {neighborhood}</h2>
            <div className="text-sm text-foreground leading-relaxed whitespace-pre-line">
              {guide}
            </div>
          </div>
        )}

        {/* Property Type Breakdown */}
        {propertyTypes && propertyTypes.length > 0 && (
          <div className="bg-card border border-border rounded-xl p-6 mb-8">
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">Available Property Types</h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {propertyTypes.map((pt: any) => (
                <div key={pt.propertyType} className="flex items-center justify-between bg-muted/50 rounded-lg px-4 py-3">
                  <span className="text-sm text-foreground font-medium">
                    {PropertyTypeLabels[pt.propertyType as keyof typeof PropertyTypeLabels] || pt.propertyType}
                  </span>
                  <span className="text-xs text-muted-foreground bg-background px-2 py-0.5 rounded-md">
                    {pt.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* CTA */}
        <div className="bg-primary-50 dark:bg-primary-950/30 border border-primary-200 dark:border-primary-800 rounded-xl p-6 text-center">
          <h3 className="font-semibold text-foreground mb-2">Find your home in {neighborhood}</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Browse {stats.listingCount || ""} available rentals in this neighborhood
          </p>
          <Link href={`/search?neighborhood=${encodeURIComponent(neighborhood)}`}>
            <Button className="bg-primary-600 text-white hover:bg-primary-700 rounded-xl">
              <Search className="w-4 h-4 mr-2" />
              Search {neighborhood}
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
};

export default NeighborhoodGuidePage;
