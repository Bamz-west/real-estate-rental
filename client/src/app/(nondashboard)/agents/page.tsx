"use client";

import { useGetAgentDirectoryQuery } from "@/state/api";
import { useState } from "react";
import { Users, Search, ShieldCheck, Star, Building, MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { debounce } from "lodash";

const AgentDirectoryPage = () => {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  const debouncedSetSearch = debounce((val: string) => setDebouncedSearch(val), 400);

  const { data: agents, isLoading } = useGetAgentDirectoryQuery({
    search: debouncedSearch || undefined,
    verified: verifiedOnly ? "true" : undefined,
  });

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-6 py-10">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <Users className="w-6 h-6 text-primary" />
            <h1 className="text-2xl font-bold text-foreground">Agent Directory</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Find verified property agents and managers across Lagos
          </p>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search by name or agency..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                debouncedSetSearch(e.target.value);
              }}
              className="pl-9 rounded-xl"
            />
          </div>
          <Button
            variant={verifiedOnly ? "default" : "outline"}
            size="sm"
            className="rounded-xl"
            onClick={() => setVerifiedOnly(!verifiedOnly)}
          >
            <ShieldCheck className="w-4 h-4 mr-1.5" />
            Verified Only
          </Button>
        </div>

        {/* Loading */}
        {isLoading && (
          <div className="flex items-center justify-center py-20">
            <div className="w-7 h-7 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
          </div>
        )}

        {/* Empty */}
        {!isLoading && (!agents || agents.length === 0) && (
          <div className="text-center py-20 bg-card border border-border rounded-xl">
            <Users className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
            <h3 className="font-semibold text-foreground mb-1">No agents found</h3>
            <p className="text-sm text-muted-foreground">Try adjusting your search criteria.</p>
          </div>
        )}

        {/* Agent Grid */}
        {!isLoading && agents && agents.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {agents.map((agent: any) => (
              <div
                key={agent.cognitoId}
                className="bg-card border border-border rounded-xl p-5 hover:shadow-sm transition-shadow"
              >
                <div className="flex items-start gap-4">
                  <Avatar className="h-12 w-12 flex-shrink-0">
                    <AvatarImage src={agent.profileImageUrl || ""} />
                    <AvatarFallback className="bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300 font-semibold">
                      {agent.name?.charAt(0)?.toUpperCase()}
                    </AvatarFallback>
                  </Avatar>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <h3 className="font-semibold text-foreground text-sm truncate">{agent.name}</h3>
                      {agent.isVerified && (
                        <ShieldCheck className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                      )}
                    </div>

                    {agent.agencyName && (
                      <p className="text-xs text-muted-foreground mb-2">{agent.agencyName}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Building className="w-3.5 h-3.5" />
                        {agent.listingCount} listing{agent.listingCount !== 1 ? "s" : ""}
                      </span>

                      {agent.avgRating && (
                        <span className="flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 text-amber-500" />
                          {agent.avgRating} ({agent.totalReviews})
                        </span>
                      )}
                    </div>

                    {agent.neighborhoods.length > 0 && (
                      <div className="flex items-center gap-1 mt-2 text-xs text-muted-foreground">
                        <MapPin className="w-3 h-3 flex-shrink-0" />
                        <span className="truncate">{agent.neighborhoods.join(", ")}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default AgentDirectoryPage;
