"use client";

import { useGetMarketDataQuery } from "@/state/api";
import React from "react";
import { NIGERIAN_CITIES, PropertyTypeEnum, PropertyTypeLabels } from "@/lib/constants";
import { formatNaira, cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";
import { BarChart3, TrendingUp, Building, Home, ArrowUpDown } from "lucide-react";
import { useState } from "react";

const StatCard = ({ label, value, icon: Icon, color }: { label: string; value: string; icon: any; color: string }) => (
  <div className="bg-card border border-border rounded-xl p-5">
    <div className="flex items-center gap-2 mb-2">
      <div className={cn("p-1.5 rounded-lg", color)}>
        <Icon className="w-4 h-4" />
      </div>
      <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{label}</span>
    </div>
    <p className="text-xl font-bold text-foreground">{value}</p>
  </div>
);

const MarketDataPage = () => {
  const [city, setCity] = useState("all");
  const [neighborhood, setNeighborhood] = useState("all");
  const [propertyType, setPropertyType] = useState("all");
  const [beds, setBeds] = useState("any");

  const selectedCityConfig = city !== "all" ? NIGERIAN_CITIES[city] : null;

  const { data, isLoading, isError } = useGetMarketDataQuery({
    neighborhood: neighborhood !== "all" ? neighborhood : undefined,
    propertyType: propertyType !== "all" ? propertyType : undefined,
    beds: beds !== "any" ? beds : undefined,
  });

  const stats = data?.stats || [];
  const totalListings = data?.totalListings || 0;

  // Compute overall aggregates when showing all neighborhoods
  const overallAvg = stats.length > 0
    ? Math.round(stats.reduce((sum: number, s: any) => sum + s.avgPrice * s.listingCount, 0) / totalListings)
    : 0;
  const overallMin = stats.length > 0 ? Math.min(...stats.map((s: any) => s.minPrice)) : 0;
  const overallMax = stats.length > 0 ? Math.max(...stats.map((s: any) => s.maxPrice)) : 0;

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-6 py-10">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <BarChart3 className="w-6 h-6 text-primary" />
            <h1 className="text-2xl font-bold text-foreground">
              {selectedCityConfig ? `${selectedCityConfig.name} Rental Price Index` : "Nigeria Rental Price Index"}
            </h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Real-time rental market data aggregated from {totalListings} active listings
            {selectedCityConfig ? ` across ${selectedCityConfig.name}` : " across Nigeria"}
          </p>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 mb-6">
          <CustomSelect
            value={city}
            onValueChange={(v) => { setCity(v); setNeighborhood("all"); }}
            placeholder="State"
            options={[
              { value: "all", label: "All States" },
              ...Object.entries(NIGERIAN_CITIES).map(([key, config]) => ({
                value: key, label: config.state,
              })),
            ]}
            triggerClassName="w-[160px] rounded-xl"
          />

          <CustomSelect
            value={neighborhood}
            onValueChange={setNeighborhood}
            placeholder="City / Area"
            options={[
              { value: "all", label: "All Cities / Areas" },
              ...(selectedCityConfig
                ? Object.entries(selectedCityConfig.zones).flatMap(([zone, areas]) =>
                    areas.map((n) => ({ value: n, label: `${n} (${zone})` }))
                  )
                : Object.entries(NIGERIAN_CITIES).flatMap(([, config]) =>
                    Object.values(config.zones).flat().map((n) => ({ value: n, label: n }))
                  )
              ),
            ]}
            triggerClassName="w-[200px] rounded-xl"
          />

          <CustomSelect
            value={propertyType}
            onValueChange={setPropertyType}
            placeholder="Property Type"
            options={[
              { value: "all", label: "All Types" },
              ...Object.entries(PropertyTypeLabels).map(([key, label]) => ({
                value: key, label,
              })),
            ]}
            triggerClassName="w-[180px] rounded-xl"
          />

          <CustomSelect
            value={beds}
            onValueChange={setBeds}
            placeholder="Bedrooms"
            options={[
              { value: "any", label: "Any Beds" },
              ...[1, 2, 3, 4, 5].map((b) => ({
                value: String(b), label: `${b} Bed${b > 1 ? "s" : ""}`,
              })),
            ]}
            triggerClassName="w-[130px] rounded-xl"
          />
        </div>

        {/* Loading */}
        {isLoading && (
          <div className="flex items-center justify-center py-20">
            <div className="flex flex-col items-center gap-3">
              <div className="w-7 h-7 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
              <p className="text-sm text-muted-foreground">Crunching market data...</p>
            </div>
          </div>
        )}

        {/* Error */}
        {isError && (
          <div className="text-center py-20">
            <p className="text-sm text-red-500">Failed to load market data. Please try again.</p>
          </div>
        )}

        {/* Results */}
        {!isLoading && !isError && (
          <>
            {/* Summary Stats */}
            {totalListings > 0 && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
                <StatCard
                  label="Active Listings"
                  value={totalListings.toLocaleString()}
                  icon={Building}
                  color="bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400"
                />
                <StatCard
                  label="Average Rent"
                  value={formatNaira(overallAvg)}
                  icon={TrendingUp}
                  color="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
                />
                <StatCard
                  label="Lowest"
                  value={formatNaira(overallMin)}
                  icon={ArrowUpDown}
                  color="bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400"
                />
                <StatCard
                  label="Highest"
                  value={formatNaira(overallMax)}
                  icon={Home}
                  color="bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400"
                />
              </div>
            )}

            {/* Neighborhood Table */}
            {stats.length > 0 ? (
              <div className="bg-card border border-border rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-border">
                  <h2 className="text-sm font-semibold text-foreground">
                    {neighborhood !== "all" ? `${neighborhood} Breakdown` : "Price by Neighborhood"}
                  </h2>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/50">
                        <th className="text-left px-5 py-3 font-medium text-muted-foreground">Neighborhood</th>
                        <th className="text-right px-5 py-3 font-medium text-muted-foreground">Listings</th>
                        <th className="text-right px-5 py-3 font-medium text-muted-foreground">Avg Rent</th>
                        <th className="text-right px-5 py-3 font-medium text-muted-foreground">Median</th>
                        <th className="text-right px-5 py-3 font-medium text-muted-foreground">Min</th>
                        <th className="text-right px-5 py-3 font-medium text-muted-foreground">Max</th>
                        <th className="text-left px-5 py-3 font-medium text-muted-foreground">Top Type</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.map((row: any) => (
                        <tr
                          key={row.neighborhood}
                          className="border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                        >
                          <td className="px-5 py-3 font-medium text-foreground">{row.neighborhood}</td>
                          <td className="px-5 py-3 text-right text-muted-foreground">{row.listingCount}</td>
                          <td className="px-5 py-3 text-right font-semibold text-foreground">{formatNaira(row.avgPrice)}</td>
                          <td className="px-5 py-3 text-right text-muted-foreground">{formatNaira(row.medianPrice)}</td>
                          <td className="px-5 py-3 text-right text-muted-foreground">{formatNaira(row.minPrice)}</td>
                          <td className="px-5 py-3 text-right text-muted-foreground">{formatNaira(row.maxPrice)}</td>
                          <td className="px-5 py-3 text-muted-foreground">
                            {row.topPropertyType ? (
                              <span className="text-xs bg-muted px-2 py-0.5 rounded-md">
                                {PropertyTypeLabels[row.topPropertyType as PropertyTypeEnum] || row.topPropertyType}
                              </span>
                            ) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="text-center py-20 bg-card border border-border rounded-xl">
                <BarChart3 className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                <h3 className="font-semibold text-foreground mb-1">No data available</h3>
                <p className="text-sm text-muted-foreground max-w-xs mx-auto">
                  There are no active listings matching these filters. Try broadening your search.
                </p>
              </div>
            )}

            {/* Last Updated */}
            {data?.lastUpdated && (
              <p className="text-xs text-muted-foreground mt-4 text-right">
                Data as of {new Date(data.lastUpdated).toLocaleString("en-NG")}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default MarketDataPage;
