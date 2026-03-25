"use client";

import { NIGERIAN_CITIES } from "@/lib/constants";
import { MapPin } from "lucide-react";
import Link from "next/link";

const NeighborhoodsPage = () => {
  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-6 py-10">
        <div className="mb-8">
          <div className="flex items-center gap-2 mb-2">
            <MapPin className="w-6 h-6 text-primary" />
            <h1 className="text-2xl font-bold text-foreground">Neighborhood Guides</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Explore neighborhoods across Nigeria to find the perfect area for your next home
          </p>
        </div>

        {Object.entries(NIGERIAN_CITIES).map(([cityKey, config]) => (
          <div key={cityKey} className="mb-10">
            <h2 className="text-lg font-bold text-foreground mb-4">{config.name}, {config.state}</h2>

            {Object.entries(config.zones).map(([zone, areas]) => (
              <div key={zone} className="mb-6">
                <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">{zone}</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {areas.map((area) => (
                    <Link
                      key={area}
                      href={`/neighborhoods/${encodeURIComponent(area)}`}
                      className="bg-card border border-border rounded-xl p-4 hover:border-primary-400 hover:shadow-sm transition-all group"
                    >
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-muted-foreground group-hover:text-primary-600 transition-colors" />
                        <span className="text-sm font-medium text-foreground group-hover:text-primary-700 dark:group-hover:text-primary-400 transition-colors">
                          {area}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

export default NeighborhoodsPage;
