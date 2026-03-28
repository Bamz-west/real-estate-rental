"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { useDispatch } from "react-redux";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { setFilters } from "@/state";
import { ArrowRight, Shield, Star, Building } from "lucide-react";
import LocationSearch from "@/components/LocationSearch";

const HeroSection = () => {
    const dispatch = useDispatch();
    const [searchQuery, setSearchQuery] = useState("");
    const router = useRouter();

    const handleLocationSelect = (location: string, coordinates: [number, number]) => {
        const [lng, lat] = coordinates;

        dispatch(setFilters({
            location,
            coordinates: [lng, lat]
        }));

        const params = new URLSearchParams({
            location,
            latitude: lat.toString(),
            longitude: lng.toString()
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

            {/* Gradient overlay */}
            <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/40 to-black/70" />

            {/* Decorative gradient orbs */}
            <div className="absolute top-1/4 left-1/4 w-48 sm:w-72 lg:w-96 h-48 sm:h-72 lg:h-96 bg-primary-500/20 rounded-full blur-3xl" />
            <div className="absolute bottom-1/4 right-1/4 w-40 sm:w-60 lg:w-80 h-40 sm:h-60 lg:h-80 bg-blue-400/15 rounded-full blur-3xl" />

            <div className="relative w-full max-w-5xl mx-auto px-6 sm:px-8 lg:px-12 text-center">
                <motion.div
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.7 }}
                >
                    <motion.div
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: 0.2 }}
                        className="inline-flex items-center gap-2 bg-white/10 backdrop-blur-md rounded-full px-5 py-2.5 mb-8 border border-white/10"
                    >
                        <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        <span className="text-white/90 text-sm font-medium">Nigeria&apos;s most trusted rental platform</span>
                    </motion.div>

                    <h1 className="text-4xl sm:text-5xl lg:text-7xl font-bold text-white leading-tight mb-6">
                        Find your perfect
                        <span className="block bg-gradient-to-r from-primary-300 via-blue-300 to-cyan-300 bg-clip-text text-transparent">
                            place to call home
                        </span>
                    </h1>

                    <p className="text-lg sm:text-xl text-white/70 mb-10 max-w-2xl mx-auto leading-relaxed">
                        Explore verified rental properties across Nigeria. Compare, connect, and move in with confidence.
                    </p>

                    {/* Search bar */}
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.4 }}
                        className="flex flex-col sm:flex-row gap-3 max-w-2xl mx-auto"
                    >
                        <LocationSearch
                            value={searchQuery}
                            onChange={setSearchQuery}
                            onSelect={handleLocationSelect}
                            variant="hero"
                            className="flex-1"
                            placeholder="Search city, area, or address..."
                        />

                        <Button
                            onClick={() => {
                                if (searchQuery.trim()) {
                                    // Trigger a manual search via the component
                                    const el = document.querySelector<HTMLInputElement>('[data-hero-search]');
                                    el?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
                                }
                            }}
                            className="h-14 px-8 bg-gradient-to-r from-primary-600 to-primary-700 text-white rounded-2xl hover:from-primary-700 hover:to-primary-800 text-base font-semibold shadow-2xl shadow-primary-900/30"
                        >
                            Search
                            <ArrowRight className="w-5 h-5 ml-2" />
                        </Button>
                    </motion.div>

                    {/* Trust signals */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: 0.6 }}
                        className="flex flex-wrap justify-center gap-4 sm:gap-8 mt-8 sm:mt-14"
                    >
                        {[
                            { icon: Building, value: "2,500+", label: "Properties" },
                            { icon: Shield, value: "500+", label: "Verified Agents" },
                            { icon: Star, value: "10K+", label: "Happy Tenants" },
                        ].map((stat) => (
                            <div key={stat.label} className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center border border-white/10">
                                    <stat.icon className="w-5 h-5 text-primary-300" />
                                </div>
                                <div className="text-left">
                                    <p className="text-xl font-bold text-white">{stat.value}</p>
                                    <p className="text-xs text-white/50">{stat.label}</p>
                                </div>
                            </div>
                        ))}
                    </motion.div>
                </motion.div>
            </div>

            {/* Bottom fade into content - only visible in dark mode */}
            <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-background to-transparent hidden dark:block" />
        </div>
    );
}

export default HeroSection;
