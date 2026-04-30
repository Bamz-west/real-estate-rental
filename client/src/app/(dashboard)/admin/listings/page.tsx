"use client";

import RequireAdminTier from "@/components/RequireAdminTier";

import {
  useGetAdminListingsQuery,
  useApproveListingMutationMutation,
  useRejectListingMutationMutation,
  useSuspendListingMutationMutation,
  useSetListingVerifiedMutation,
} from "@/state/api";
import { formatNaira } from "@/lib/utils";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { CheckCircle, XCircle, Ban, Eye, Building, Filter, Search, ShieldCheck, ShieldOff } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { motion } from "framer-motion";

const statusConfig: Record<string, { bg: string; text: string; dot: string }> = {
  Live: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  PendingReview: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
  Approved: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  Rejected: { bg: "bg-rose-50", text: "text-rose-700", dot: "bg-rose-500" },
  Suspended: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500" },
  Draft: { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
  Removed: { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
};

const tabs = [
  { key: "all", label: "All" },
  { key: "PendingReview", label: "Pending" },
  { key: "Live", label: "Live" },
  { key: "Suspended", label: "Suspended" },
  { key: "Rejected", label: "Rejected" },
  { key: "Draft", label: "Draft" },
];

const AdminListings = () => {
  const [statusFilter, setStatusFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading } = useGetAdminListingsQuery({ status: statusFilter, page, search });

  const [approveListing] = useApproveListingMutationMutation();
  const [rejectListing] = useRejectListingMutationMutation();
  const [suspendListing] = useSuspendListingMutationMutation();
  const [setListingVerified] = useSetListingVerifiedMutation();

  const listings = data?.listings ?? [];
  const totalPages = data?.totalPages ?? 1;

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Listing Management</h1>
        <p className="text-muted-foreground text-sm mt-1">Review, approve, and moderate property listings</p>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search by property name, manager, or location"
          className="w-full pl-9 pr-3 py-2 rounded-xl border border-border/50 bg-card text-sm focus:outline-none focus:ring-2 focus:ring-primary-500"
        />
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            onClick={() => { setStatusFilter(tab.key); setPage(1); }}
            className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
              statusFilter === tab.key
                ? "bg-primary-700 text-white shadow-sm"
                : "bg-card text-muted-foreground border border-border/50 hover:bg-muted"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-card rounded-2xl border border-border/50 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="flex items-center justify-center py-20">
            <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border/50">
                  <th className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Property</th>
                  <th className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Manager</th>
                  <th className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Price</th>
                  <th className="px-3 sm:px-6 py-3 sm:py-4 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</th>
                  <th className="px-6 py-4 text-right text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {listings.map((listing: any, i: number) => {
                  const cfg = statusConfig[listing.status] || statusConfig.Draft;
                  return (
                    <motion.tr
                      key={listing.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: i * 0.03 }}
                      className="hover:bg-muted/50 transition-colors"
                    >
                      <td className="px-3 sm:px-6 py-3 sm:py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 relative rounded-xl overflow-hidden bg-muted flex-shrink-0">
                            <Image
                              src={listing.photoUrls?.[0] || "/placeholder.jpg"}
                              alt={listing.name}
                              fill
                              className="object-cover"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-foreground truncate">{listing.name}</p>
                            <p className="text-xs text-muted-foreground truncate">{listing.location?.city}, {listing.location?.state}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-muted-foreground">{listing.manager?.name}</td>
                      <td className="px-6 py-4 text-sm font-semibold text-foreground">{formatNaira(listing.pricePerMonth)}/mo</td>
                      <td className="px-3 sm:px-6 py-3 sm:py-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${cfg.bg} ${cfg.text}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                            {listing.status === "PendingReview" ? "Pending" : listing.status}
                          </span>
                          {listing.verifiedAt && (
                            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-sky-50 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400">
                              <ShieldCheck className="w-3 h-3" />
                              Verified
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 sm:px-6 py-3 sm:py-4">
                        <div className="flex gap-1 justify-end">
                          <Link href={`/search/${listing.id}`}>
                            <Button variant="ghost" size="sm" className="h-8 w-8 p-0 rounded-lg">
                              <Eye className="w-4 h-4 text-muted-foreground" />
                            </Button>
                          </Link>
                          {(listing.status === "PendingReview" || listing.status === "Draft") && (
                            <>
                              <Button
                                variant="ghost" size="sm"
                                className="h-8 w-8 p-0 rounded-lg hover:bg-emerald-50"
                                onClick={() => approveListing(listing.id)}
                              >
                                <CheckCircle className="w-4 h-4 text-emerald-600" />
                              </Button>
                              <Button
                                variant="ghost" size="sm"
                                className="h-8 w-8 p-0 rounded-lg hover:bg-rose-50"
                                onClick={() => rejectListing({ id: listing.id, reason: "Does not meet listing standards" })}
                              >
                                <XCircle className="w-4 h-4 text-rose-600" />
                              </Button>
                            </>
                          )}
                          {listing.status === "Live" && (
                            <Button
                              variant="ghost" size="sm"
                              className="h-8 w-8 p-0 rounded-lg hover:bg-orange-50"
                              onClick={() => suspendListing({ id: listing.id, reason: "Under review" })}
                            >
                              <Ban className="w-4 h-4 text-orange-600" />
                            </Button>
                          )}
                          <Button
                            variant="ghost" size="sm"
                            className="h-8 w-8 p-0 rounded-lg hover:bg-sky-50"
                            title={listing.verifiedAt ? "Remove verification" : "Mark as verified"}
                            onClick={() => setListingVerified({ id: listing.id, verified: !listing.verifiedAt })}
                          >
                            {listing.verifiedAt ? (
                              <ShieldOff className="w-4 h-4 text-muted-foreground" />
                            ) : (
                              <ShieldCheck className="w-4 h-4 text-sky-600" />
                            )}
                          </Button>
                        </div>
                      </td>
                    </motion.tr>
                  );
                })}
                {listings.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-16 text-center">
                      <Building className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
                      <p className="text-muted-foreground text-sm">No listings found</p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-border/50">
            <p className="text-sm text-muted-foreground">Page {page} of {totalPages}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded-lg">
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)} className="rounded-lg">
                Next
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const AdminListingsGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "Admin", "ContentModerator"]}>
    <AdminListings />
  </RequireAdminTier>
);

export default AdminListingsGuarded;
