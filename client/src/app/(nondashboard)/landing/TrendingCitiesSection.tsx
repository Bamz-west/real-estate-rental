"use client";

import { motion } from "framer-motion";
import { NIGERIAN_CITIES } from "@/lib/constants";
import { useGetCityStatsQuery } from "@/state/api";
import { MapPin, ArrowRight, Building, TrendingUp } from "lucide-react";
import Link from "next/link";

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.15 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
};

const TrendingCitiesSection = () => {
  const { data: cityStats } = useGetCityStatsQuery();

  const cities = Object.entries(NIGERIAN_CITIES).map(([key, config]) => {
    const stat = cityStats?.find(
      (s) => s.city?.toLowerCase() === config.name.toLowerCase()
    );
    return {
      key,
      ...config,
      listingCount: stat?.count || 0,
    };
  });

  return (
    <div className="py-20 bg-muted/30">
      <div className="max-w-7xl mx-auto px-6 sm:px-8 lg:px-12">
        <motion.div
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          variants={containerVariants}
        >
          {/* Header */}
          <motion.div variants={itemVariants} className="text-center mb-12">
            <span className="inline-flex items-center gap-2 bg-primary-100 dark:bg-primary-900/50 text-primary-700 dark:text-primary-300 text-sm font-semibold px-4 py-1.5 rounded-full mb-3">
              <TrendingUp className="w-3.5 h-3.5" />
              Trending Cities
            </span>
            <h2 className="text-3xl lg:text-4xl font-bold text-foreground mt-3">
              Explore rentals across Nigeria
            </h2>
            <p className="text-muted-foreground mt-3 max-w-xl mx-auto">
              From the hustle of Lagos to the serenity of Abeokuta — find your next home in any major city.
            </p>
          </motion.div>

          {/* City Grid */}
          <motion.div
            variants={containerVariants}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
          >
            {cities.map((city) => (
              <motion.div key={city.key} variants={itemVariants}>
                <Link href={`/search?location=${encodeURIComponent(city.name)}`}>
                  <div className="group relative bg-card border border-border rounded-2xl overflow-hidden hover:shadow-lg transition-all duration-300">
                    {/* City Visual */}
                    <div className={`relative h-44 overflow-hidden bg-gradient-to-br ${city.gradient}`}>
                      <div className="absolute inset-0 bg-black/10 group-hover:bg-black/5 transition-colors" />
                      {/* Abstract decorative elements */}
                      <div className="absolute -top-6 -right-6 w-24 h-24 bg-white/10 rounded-full" />
                      <div className="absolute -bottom-4 -left-4 w-20 h-20 bg-white/10 rounded-full" />
                      <div className="absolute top-1/2 right-1/3 w-12 h-12 bg-white/5 rounded-lg rotate-45" />

                      {/* City name overlay */}
                      <div className="absolute bottom-4 left-4">
                        <h3 className="text-xl font-bold text-white drop-shadow-md">{city.name}</h3>
                        <p className="text-white/80 text-sm drop-shadow-sm">{city.state} State</p>
                      </div>
                    </div>

                    {/* Stats */}
                    <div className="p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Building className="w-4 h-4" />
                          <span>
                            {city.listingCount > 0
                              ? `${city.listingCount.toLocaleString()} listing${city.listingCount !== 1 ? "s" : ""}`
                              : "Coming soon"}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 text-sm text-muted-foreground">
                          <MapPin className="w-3.5 h-3.5" />
                          <span>
                            {Object.values(city.zones).flat().length} areas
                          </span>
                        </div>
                      </div>

                      {/* Neighborhoods preview */}
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {Object.values(city.zones)
                          .flat()
                          .slice(0, 3)
                          .map((area) => (
                            <span
                              key={area}
                              className="text-[11px] bg-muted px-2 py-0.5 rounded-md text-muted-foreground"
                            >
                              {area}
                            </span>
                          ))}
                        {Object.values(city.zones).flat().length > 3 && (
                          <span className="text-[11px] text-muted-foreground px-1">
                            +{Object.values(city.zones).flat().length - 3} more
                          </span>
                        )}
                      </div>

                      {/* Explore link */}
                      <div className="flex items-center gap-1 mt-3 text-sm font-medium text-primary-600 group-hover:text-primary-700 transition-colors">
                        Explore {city.name}
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </div>
                    </div>
                  </div>
                </Link>
              </motion.div>
            ))}
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
};

export default TrendingCitiesSection;
