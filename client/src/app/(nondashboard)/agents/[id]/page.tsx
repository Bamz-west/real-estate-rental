"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { useGetAgentProfileQuery } from "@/state/api";
import Card from "@/components/Card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ShieldCheck, Star, Building, MapPin, CalendarDays, ArrowLeft, Users } from "lucide-react";

const monthYear = (d: string | Date) =>
  new Date(d).toLocaleDateString("en-NG", { month: "long", year: "numeric" });

const AgentProfilePage = () => {
  const params = useParams();
  const cognitoId = String(params.id);
  const { data, isLoading, isError } = useGetAgentProfileQuery(cognitoId);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-7 h-7 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <Users className="w-10 h-10 text-muted-foreground/40" />
        <div>
          <h1 className="text-lg font-semibold text-foreground">Agent not found</h1>
          <p className="text-sm text-muted-foreground mt-1">
            This profile may have been removed.
          </p>
        </div>
        <Link href="/agents" className="text-sm font-semibold text-primary-600 hover:text-primary-700">
          Back to the directory
        </Link>
      </div>
    );
  }

  const { agent, properties } = data;

  return (
    <div className="min-h-screen bg-background">
      {/* Profile header */}
      <div className="border-b border-border bg-muted/30">
        <div className="max-w-6xl mx-auto px-6 pt-8 pb-10">
          <Link
            href="/agents"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
          >
            <ArrowLeft className="w-4 h-4" /> All agents
          </Link>

          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <Avatar className="h-20 w-20 border border-border">
              <AvatarImage src={agent.profileImageUrl || ""} />
              <AvatarFallback className="bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300 text-2xl font-semibold">
                {agent.name?.charAt(0)?.toUpperCase()}
              </AvatarFallback>
            </Avatar>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
                  {agent.name}
                </h1>
                {agent.isVerified && (
                  <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 text-xs font-medium px-2.5 py-1 rounded-md">
                    <ShieldCheck className="w-3.5 h-3.5" /> Identity verified
                  </span>
                )}
              </div>
              {agent.agencyName && (
                <p className="text-muted-foreground mt-1">{agent.agencyName}</p>
              )}

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-3 text-sm text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Building className="w-4 h-4" />
                  {agent.listingCount} live listing{agent.listingCount !== 1 ? "s" : ""}
                </span>
                {agent.avgRating && (
                  <span className="flex items-center gap-1.5">
                    <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                    {agent.avgRating} from {agent.totalReviews} review{agent.totalReviews !== 1 ? "s" : ""}
                  </span>
                )}
                {agent.cities?.length > 0 && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-4 h-4" />
                    {agent.cities.join(", ")}
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4" />
                  On Havyn since {monthYear(agent.joinedAt)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Listings */}
      <div className="max-w-6xl mx-auto px-6 py-10">
        <h2 className="text-lg font-semibold text-foreground mb-5">
          {properties.length > 0
            ? `Listings by ${agent.name}`
            : "No live listings right now"}
        </h2>

        {properties.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {properties.map((property) => (
              <Card
                key={property.id}
                property={property}
                isFavorite={false}
                onFavoriteToggle={() => {}}
                showFavoriteButton={false}
                propertyLink={`/search/${property.id}`}
              />
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Check back later, or browse{" "}
            <Link href="/search" className="text-primary-600 font-medium hover:text-primary-700">
              all available listings
            </Link>
            .
          </p>
        )}
      </div>
    </div>
  );
};

export default AgentProfilePage;
