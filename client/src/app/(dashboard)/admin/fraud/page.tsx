"use client";

import RequireAdminTier from "@/components/RequireAdminTier";

import { useGetFlaggedListingsQuery, useSuspendListingMutationMutation } from "@/state/api";
import Header from "@/components/Header";
import { AlertTriangle, ExternalLink, ShieldAlert } from "lucide-react";
import { formatNaira } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { useState } from "react";

const riskLevel = (score: number) => {
  if (score >= 80) return { label: "Critical", bg: "bg-red-100 dark:bg-red-950", text: "text-red-700 dark:text-red-400", dot: "bg-red-500" };
  if (score >= 60) return { label: "High", bg: "bg-orange-100 dark:bg-orange-950", text: "text-orange-700 dark:text-orange-400", dot: "bg-orange-500" };
  if (score >= 40) return { label: "Medium", bg: "bg-amber-100 dark:bg-amber-950", text: "text-amber-700 dark:text-amber-400", dot: "bg-amber-500" };
  return { label: "Low", bg: "bg-yellow-100 dark:bg-yellow-950", text: "text-yellow-700 dark:text-yellow-400", dot: "bg-yellow-500" };
};

const FraudDetectionPage = () => {
  const [minScore, setMinScore] = useState(30);
  const { data: listings, isLoading } = useGetFlaggedListingsQuery({ minScore });
  const [suspendListing] = useSuspendListingMutationMutation();

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <Header
        title="Fraud Detection"
        subTitle="AI-flagged listings with suspicious indicators"
      />

      <div className="flex items-center gap-3 mb-6">
        <span className="text-sm text-muted-foreground">Min Score:</span>
        {[30, 50, 70].map((s) => (
          <Button
            key={s}
            variant={minScore === s ? "default" : "outline"}
            size="sm"
            className="rounded-xl text-xs"
            onClick={() => setMinScore(s)}
          >
            {s}+
          </Button>
        ))}
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-20">
          <div className="w-7 h-7 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
        </div>
      )}

      {!isLoading && (!listings || listings.length === 0) && (
        <div className="text-center py-20 bg-card border border-border rounded-xl">
          <ShieldAlert className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
          <h3 className="font-semibold text-foreground mb-1">No flagged listings</h3>
          <p className="text-sm text-muted-foreground">
            All listings are below the selected risk threshold.
          </p>
        </div>
      )}

      {!isLoading && listings && listings.length > 0 && (
        <div className="space-y-4">
          {listings.map((listing: any) => {
            const risk = riskLevel(listing.fraudScore);
            return (
              <div key={listing.id} className="bg-card border border-border rounded-xl p-5">
                <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${risk.bg} ${risk.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${risk.dot}`} />
                        {risk.label} Risk — Score: {listing.fraudScore}
                      </span>
                      <span className="text-xs text-muted-foreground capitalize px-2 py-0.5 bg-muted rounded-md">
                        {listing.status}
                      </span>
                    </div>

                    <h3 className="font-semibold text-foreground text-lg mb-1">
                      {listing.name}
                    </h3>

                    <p className="text-sm text-muted-foreground mb-2">
                      {listing.location?.city}, {listing.neighborhood || "N/A"} — {formatNaira(listing.pricePerMonth)}/mo
                    </p>

                    <p className="text-sm text-muted-foreground mb-3">
                      Manager: {listing.manager?.name} ({listing.manager?.email})
                      {listing.manager?.isVerified && (
                        <span className="ml-1 text-emerald-600 text-xs">(Verified)</span>
                      )}
                    </p>

                    {listing.fraudFlags && listing.fraudFlags.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Flags</p>
                        {listing.fraudFlags.map((flag: string, i: number) => (
                          <div key={i} className="flex items-start gap-2 text-sm">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 mt-0.5 flex-shrink-0" />
                            <span className="text-foreground">{flag}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-2 lg:w-36">
                    <Link href={`/search/${listing.id}`} target="_blank">
                      <Button variant="outline" size="sm" className="w-full rounded-xl text-xs">
                        <ExternalLink className="w-3.5 h-3.5 mr-1.5" />
                        View Listing
                      </Button>
                    </Link>
                    {listing.status !== "Suspended" && (
                      <Button
                        variant="destructive"
                        size="sm"
                        className="w-full rounded-xl text-xs"
                        onClick={() => suspendListing({ id: listing.id, reason: "Flagged by fraud detection system" })}
                      >
                        Suspend
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const FraudDetectionPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "Admin", "ContentModerator"]}>
    <FraudDetectionPage />
  </RequireAdminTier>
);

export default FraudDetectionPageGuarded;
