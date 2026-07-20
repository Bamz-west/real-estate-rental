"use client";

import { motion } from "framer-motion";
import { NIGERIAN_CITIES } from "@/lib/constants";
import { useGetCityStatsQuery } from "@/state/api";
import { MapPin, ArrowRight, Building, TrendingUp } from "lucide-react";
import Link from "next/link";
import Image from "next/image";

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

// City-specific skyline SVG paths for visual identity
const citySkylines: Record<string, string> = {
  Lagos:
    "M0,80 L15,65 L15,40 L25,40 L25,55 L35,55 L35,30 L50,30 L50,50 L60,50 L60,20 L75,20 L75,45 L85,45 L85,35 L100,35 L100,55 L110,55 L110,25 L125,25 L125,50 L140,50 L140,60 L155,60 L155,45 L170,45 L170,55 L185,55 L185,40 L200,40 L200,80 Z",
  Abuja:
    "M0,80 L20,70 L20,50 L30,45 L40,50 L40,35 L55,20 L70,35 L70,50 L80,50 L80,55 L95,55 L95,40 L110,40 L110,55 L120,55 L120,45 L130,30 L140,45 L140,60 L155,60 L155,50 L170,50 L170,65 L185,65 L185,55 L200,55 L200,80 Z",
  Ibadan:
    "M0,80 L10,70 L25,70 L25,55 L35,55 L35,45 L50,45 L50,60 L65,60 L65,50 L75,50 L75,40 L90,40 L90,55 L105,55 L105,50 L115,50 L115,60 L130,60 L130,45 L145,45 L145,55 L160,55 L160,65 L175,65 L175,50 L190,50 L190,70 L200,70 L200,80 Z",
  Abeokuta:
    "M0,80 L15,72 L15,55 L30,55 L30,65 L45,65 L45,50 L55,45 L65,50 L65,60 L80,60 L80,48 L95,35 L110,48 L110,58 L125,58 L125,52 L140,52 L140,62 L155,62 L155,55 L170,55 L170,68 L185,68 L185,60 L200,60 L200,80 Z",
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

  const mostActiveKey = cities.reduce(
    (top, city) => (city.listingCount > top.count ? { key: city.key, count: city.listingCount } : top),
    { key: "", count: 0 }
  ).key;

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
          <motion.div variants={itemVariants} className="flex items-end justify-between gap-6 mb-10">
            <div>
              <p className="text-sm font-semibold text-primary uppercase tracking-wider">
                Browse by area
              </p>
              <h2 className="font-display text-3xl lg:text-[40px] font-bold tracking-tight text-foreground mt-2">
                Find your neighbourhood
              </h2>
              <p className="text-muted-foreground mt-3 max-w-lg">
                From the hustle of Lagos to the calm of Abeokuta — pick a city
                and see what&apos;s available.
              </p>
            </div>
          </motion.div>

          {/* City Grid */}
          <motion.div
            variants={containerVariants}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
          >
            {cities.map((city) => (
              <motion.div key={city.key} variants={itemVariants}>
                <Link
                  href={`/search?location=${encodeURIComponent(
                    city.name
                  )}&coordinates=${city.coordinates[0]},${city.coordinates[1]}`}
                >
                  <div className="group relative bg-card border border-border rounded-2xl overflow-hidden hover:shadow-xl hover:-translate-y-1 transition-all duration-300">
                    {/* City Visual with skyline */}
                    <div
                      className={`relative h-48 overflow-hidden bg-gradient-to-br ${city.gradient}`}
                    >
                      <Image
                        src={city.image}
                        alt={`${city.name} skyline`}
                        width={400}
                        height={200}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {/* Subtle grid pattern */}
                      {/* <div
                        className="absolute inset-0 opacity-[0.07]"
                        style={{
                          backgroundImage:
                            "linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)",
                          backgroundSize: "20px 20px",
                        }}
                      /> */}

                      {/* City skyline silhouette */}
                      {/* <svg
                        className="absolute bottom-0 left-0 w-full h-20 opacity-20 group-hover:opacity-30 transition-opacity duration-300"
                        viewBox="0 0 200 80"
                        preserveAspectRatio="none"
                      >
                        <path
                          d={citySkylines[city.key] || citySkylines.Lagos}
                          fill="white"
                        />
                      </svg> */}

                      {/* Gradient overlay for text */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />

                      {/* Most-active tag / listing count badge */}
                      {city.key === mostActiveKey && city.listingCount > 0 ? (
                        <div className="absolute top-3 right-3 inline-flex items-center gap-1.5 bg-primary text-white text-xs font-semibold px-2.5 py-1 rounded-full">
                          <TrendingUp className="w-3 h-3" />
                          Most active
                        </div>
                      ) : city.listingCount > 0 ? (
                        <div className="absolute top-3 right-3 bg-white/20 backdrop-blur-md text-white text-xs font-semibold px-2.5 py-1 rounded-full border border-white/20">
                          {city.listingCount.toLocaleString()} listing
                          {city.listingCount !== 1 ? "s" : ""}
                        </div>
                      ) : null}

                      {/* City name overlay */}
                      <div className="absolute bottom-3 left-4 right-4">
                        <h3 className="text-xl font-bold text-white drop-shadow-lg">
                          {city.name}
                        </h3>
                        <p className="text-white/80 text-sm drop-shadow-md">
                          {city.state} State
                        </p>
                      </div>
                    </div>

                    {/* Stats */}
                    <div className="p-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-sm text-muted-foreground">
                          <Building className="w-4 h-4" />
                          <span>
                            {city.listingCount > 0
                              ? `${city.listingCount.toLocaleString()} available`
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
                        <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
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
