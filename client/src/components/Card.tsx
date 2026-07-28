"use client";

import { Bath, Bed, Heart, House, MapPin, Star, ShieldCheck, Crown, Video, Box } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { formatNaira, formatDistance } from "@/lib/utils";
import { motion } from "framer-motion";

const Card = ({
    property,
    isFavorite,
    onFavoriteToggle,
    showFavoriteButton = true,
    propertyLink
}: CardProps) => {
    const [imgSrc, setImgSrc] = useState(
        property.photoUrls?.[0] || "/placeholder.jpg"
    );

    return (
        <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="group bg-card rounded-2xl overflow-hidden border border-border shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 w-full"
        >
            <div className="relative">
                <div className="w-full h-52 relative overflow-hidden">
                    <Image
                        src={imgSrc}
                        alt={property.name}
                        fill
                        className="object-cover"
                        sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                        onError={() => setImgSrc("/placeholder.jpg")}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />
                </div>

                <div className="absolute top-3 left-3 flex gap-1.5 flex-wrap">
                    {(property.listingMode === "Shortlet" || property.listingMode === "Both") && (
                        <span className="bg-violet-600/90 backdrop-blur-sm text-white text-[10px] font-semibold px-2.5 py-1 rounded-lg">
                            {property.listingMode === "Both" ? "Rental & Shortlet" : "Shortlet"}
                        </span>
                    )}
                    {property.promotedUntil && new Date(property.promotedUntil) > new Date() && (
                        <span className="bg-amber-500/90 backdrop-blur-sm text-white text-[10px] font-semibold px-2.5 py-1 rounded-lg">
                            Sponsored
                        </span>
                    )}
                    {property.isFurnished && (
                        <span className="bg-blue-600/90 backdrop-blur-sm text-white text-[10px] font-semibold px-2.5 py-1 rounded-lg">
                            Furnished
                        </span>
                    )}
                    {property.isServiced && (
                        <span className="bg-emerald-600/90 backdrop-blur-sm text-white text-[10px] font-semibold px-2.5 py-1 rounded-lg">
                            Serviced
                        </span>
                    )}
                    {property.isPetsAllowed && (
                        <span className="bg-white/90 dark:bg-gray-800/90 backdrop-blur-sm text-foreground text-[10px] font-semibold px-2.5 py-1 rounded-lg">
                            Pets OK
                        </span>
                    )}
                    {property.totalUnits > 1 && (
                        <span className="bg-blue-600/90 backdrop-blur-sm text-white text-[10px] font-semibold px-2.5 py-1 rounded-lg">
                            {typeof property.availableUnits === "number"
                                ? `${property.availableUnits} of ${property.totalUnits} units left`
                                : `${property.totalUnits} units`}
                        </span>
                    )}
                    {property.isOwnershipVerified && (
                        <span className="bg-sky-500/90 backdrop-blur-sm text-white text-[10px] font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3" /> Verified
                        </span>
                    )}
                    {property.landlordBadge === "top-host" && (
                        <span className="bg-amber-600/90 backdrop-blur-sm text-white text-[10px] font-semibold px-2.5 py-1 rounded-lg flex items-center gap-1">
                            <Crown className="w-3 h-3" /> Top Host
                        </span>
                    )}
                </div>

                {showFavoriteButton && (
                    <button
                        className="absolute top-3 right-3 bg-white/90 backdrop-blur-sm hover:bg-white rounded-xl p-2 cursor-pointer transition-all shadow-sm"
                        onClick={onFavoriteToggle}
                    >
                        <Heart
                            className={`w-4 h-4 transition-colors ${
                                isFavorite ? "text-red-500 fill-red-500" : "text-muted-foreground"
                            }`}
                        />
                    </button>
                )}

                {/* Media affordances — a walkthrough is a real reason to click. */}
                {(property.virtualTourUrl || property.videoTourUrl) && (
                    <div className="absolute bottom-3 right-3 flex gap-1.5">
                        {property.videoTourUrl && (
                            <span className="bg-black/55 backdrop-blur-sm text-white text-[10px] font-semibold px-2 py-1 rounded-lg flex items-center gap-1">
                                <Video className="w-3 h-3" /> Video
                            </span>
                        )}
                        {property.virtualTourUrl && (
                            <span className="bg-black/55 backdrop-blur-sm text-white text-[10px] font-semibold px-2 py-1 rounded-lg flex items-center gap-1">
                                <Box className="w-3 h-3" /> 360°
                            </span>
                        )}
                    </div>
                )}

                <div className="absolute bottom-3 left-3">
                    {property.listingMode === "Shortlet" && property.nightlyPrice ? (
                        <p className="text-white font-bold text-lg drop-shadow-md">
                            {formatNaira(property.nightlyPrice)}
                            <span className="text-white/80 text-sm font-normal"> /night</span>
                        </p>
                    ) : (
                        <>
                            <p className="text-white font-bold text-lg drop-shadow-md">
                                {formatNaira(property.pricePerMonth)}
                                <span className="text-white/80 text-sm font-normal"> /mo</span>
                            </p>
                            {property.nightlyPrice && property.listingMode === "Both" && (
                                <p className="text-white/70 text-xs drop-shadow-md">
                                    {formatNaira(property.nightlyPrice)}/night
                                </p>
                            )}
                            {property.pricePerAnnum && (
                                <p className="text-white/70 text-xs drop-shadow-md">
                                    {formatNaira(property.pricePerAnnum)}/yr
                                </p>
                            )}
                        </>
                    )}
                </div>
            </div>

            <div className="p-4">
                <h2 className="text-base font-semibold text-foreground mb-1 line-clamp-1">
                    {propertyLink ? (
                        <Link
                            href={propertyLink}
                            className="hover:text-primary-600 transition-colors"
                            scroll={false}
                        >
                            {property.name}
                        </Link>
                    ) : (
                        property.name
                    )}
                </h2>

                <div className="flex items-center text-muted-foreground text-sm mb-3">
                    <MapPin className="w-3.5 h-3.5 mr-1 flex-shrink-0" />
                    <span className="truncate">{property?.location?.address}, {property?.location?.city}</span>
                    {typeof property.distanceMeters === "number" && (
                        <span className="ml-2 shrink-0 text-xs font-medium text-primary">
                            {formatDistance(property.distanceMeters)}
                        </span>
                    )}
                </div>

                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3 text-muted-foreground text-sm">
                        <span className="flex items-center gap-1">
                            <Bed className="w-4 h-4" />
                            {property.beds}
                        </span>
                        <span className="flex items-center gap-1">
                            <Bath className="w-4 h-4" />
                            {property.baths}
                        </span>
                        <span className="flex items-center gap-1">
                            <House className="w-4 h-4" />
                            {property.squareFeet} sqm
                        </span>
                    </div>

                    <div className="flex items-center gap-1">
                        <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                        <span className="text-sm font-semibold text-foreground">
                            {property.averageRating.toFixed(1)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                            ({property.numberOfReviews})
                        </span>
                    </div>
                </div>
            </div>
        </motion.div>
    );
}

export default Card;
