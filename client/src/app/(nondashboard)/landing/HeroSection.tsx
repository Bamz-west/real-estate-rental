"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { useDispatch } from "react-redux";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { setFilters } from "@/state";
import { Search } from "lucide-react";
import LocationSearch, { LocationSearchHandle } from "@/components/LocationSearch";

const HeroSection = () => {
    const dispatch = useDispatch();
    const [searchQuery, setSearchQuery] = useState("");
    const router = useRouter();
    const searchRef = useRef<LocationSearchHandle>(null);

    const handleLocationSelect = (location: string, coordinates: [number, number]) => {
        const [lng, lat] = coordinates;

        dispatch(setFilters({
            location,
            coordinates: [lng, lat]
        }));

        // Standardize on the `coordinates=lng,lat` param that the search page
        // (and FiltersBar's updateUrl) already parse — keeps every entry point
        // to /search on the same URL shape.
        const params = new URLSearchParams({
            location,
            coordinates: `${lng},${lat}`,
        });

        router.push(`/search?${params.toString()}`);
    };

    return (
        <div className="relative min-h-screen flex items-center justify-center overflow-hidden">
            <Image
                src={"/landing-splash.jpg"}
                alt="Havyn rental platform hero section"
                fill
                className="object-cover object-center"
                priority
            />

            {/* Legibility scrim over the photo (functional, not decorative) */}
            <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/40 to-black/70" />

            <div className="relative w-full max-w-5xl mx-auto px-6 sm:px-8 lg:px-12 text-center">
                <motion.div
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.7 }}
                >
                    <h1 className="font-display text-4xl sm:text-5xl lg:text-7xl font-bold tracking-tight text-white leading-tight mb-6">
                        Find your perfect
                        <span className="block text-primary-200">
                            place to call home
                        </span>
                    </h1>

                    <p className="text-lg sm:text-xl text-white/70 mb-10 max-w-2xl mx-auto leading-relaxed">
                        Explore verified rental properties across Nigeria. Compare, connect, and move in with confidence.
                    </p>

                    {/* Search bar — single integrated pill */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.4 }}
                        className="flex items-center gap-2 bg-white rounded-full p-1.5 pl-1 shadow-lg shadow-black/20 max-w-2xl mx-auto"
                    >
                        <LocationSearch
                            ref={searchRef}
                            value={searchQuery}
                            onChange={setSearchQuery}
                            onSelect={handleLocationSelect}
                            variant="hero"
                            className="flex-1 min-w-0"
                            placeholder="Search city, area, or address..."
                        />
                        <button
                            onClick={() => searchRef.current?.search()}
                            aria-label="Search"
                            className="h-11 shrink-0 px-5 sm:px-6 inline-flex items-center gap-2 bg-primary-700 hover:bg-primary-800 active:bg-primary-900 text-white rounded-full text-sm font-semibold transition-colors"
                        >
                            <Search className="w-4 h-4" />
                            <span className="hidden sm:inline">Search</span>
                        </button>
                    </motion.div>
                </motion.div>
            </div>

            {/* Bottom fade into content - only visible in dark mode */}
            <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-background to-transparent hidden dark:block" />
        </div>
    );
}

export default HeroSection;
