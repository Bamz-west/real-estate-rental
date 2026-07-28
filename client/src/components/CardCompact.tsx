"use client";

import { Bath, Bed, Heart, House, MapPin, Star, ShieldCheck, Crown, Video } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { formatNaira, formatDistance } from "@/lib/utils";
import { motion } from "framer-motion";

const CardCompact = ({
    property,
    isFavorite,
    onFavoriteToggle,
    showFavoriteButton = true,
    propertyLink
}: CardCompactProps) => {
    const [imgSrc, setImgSrc] = useState(
        property.photoUrls?.[0] || "/placeholder.jpg"
    );

    return (
        <motion.div
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.25 }}
            className="group bg-card rounded-2xl overflow-hidden border border-border shadow-sm hover:shadow-md transition-all duration-300 w-full flex h-36"
        >
            <div className="relative w-1/3 overflow-hidden">
                <Image
                    src={imgSrc}
                    alt={property.name}
                    fill
                    className="object-cover group-hover:scale-105 transition-transform duration-500"
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                    onError={() => setImgSrc("/placeholder.jpg")}
                />

                <div className="absolute top-2 left-2 flex gap-1 flex-col">
                    {property.promotedUntil && new Date(property.promotedUntil) > new Date() && (
                        <span className="bg-amber-500/90 backdrop-blur-sm text-white text-[10px] font-semibold px-2 py-0.5 rounded-md w-fit">
                            Sponsored
                        </span>
                    )}
                    {property.isPetsAllowed && (
                        <span className="bg-white/90 backdrop-blur-sm text-foreground text-[10px] font-semibold px-2 py-0.5 rounded-md w-fit">
                            Pets
                        </span>
                    )}
                    {property.isParkingIncluded && (
                        <span className="bg-white/90 backdrop-blur-sm text-foreground text-[10px] font-semibold px-2 py-0.5 rounded-md w-fit">
                            Parking
                        </span>
                    )}
                    {property.isOwnershipVerified && (
                        <span className="bg-sky-500/90 backdrop-blur-sm text-white text-[10px] font-semibold px-2 py-0.5 rounded-md w-fit flex items-center gap-0.5">
                            <ShieldCheck className="w-2.5 h-2.5" /> Verified
                        </span>
                    )}
                    {property.landlordBadge === "top-host" && (
                        <span className="bg-amber-600/90 backdrop-blur-sm text-white text-[10px] font-semibold px-2 py-0.5 rounded-md w-fit flex items-center gap-0.5">
                            <Crown className="w-2.5 h-2.5" /> Top Host
                        </span>
                    )}
                </div>

                {/* Media affordances — a walkthrough is a real reason to click. */}
                {(property.virtualTourUrl || property.videoTourUrl) && (
                    <div className="absolute bottom-2 right-2 flex gap-1">
                        {property.videoTourUrl && (
                            <span className="bg-black/55 backdrop-blur-sm text-white p-1 rounded-md" title="Video tour">
                                <Video className="w-2.5 h-2.5" />
                            </span>
                        )}
                        {property.virtualTourUrl && (
                            <span className="bg-black/55 backdrop-blur-sm text-white text-[9px] font-semibold px-1.5 py-1 rounded-md" title="360° tour">
                                360°
                            </span>
                        )}
                    </div>
                )}
            </div>

            <div className="w-2/3 p-4 flex flex-col justify-between">
                <div>
                    <div className="flex justify-between items-start gap-2">
                        <h2 className="text-sm font-semibold text-foreground line-clamp-1">
                            {propertyLink ? (
                                <Link
                                    href={propertyLink}
                                    className="hover:text-primary-700 transition-colors"
                                    scroll={false}
                                >
                                    {property.name}
                                </Link>
                            ) : (
                                property.name
                            )}
                        </h2>

                        {showFavoriteButton && (
                            <button
                                className="bg-muted hover:bg-muted/80 rounded-lg p-1.5 transition-colors flex-shrink-0"
                                onClick={onFavoriteToggle}
                            >
                                <Heart
                                    className={`w-3.5 h-3.5 ${
                                        isFavorite ? "text-red-500 fill-red-500" : "text-muted-foreground"
                                    }`}
                                />
                            </button>
                        )}
                    </div>

                    <div className="flex items-center text-muted-foreground text-xs mt-1">
                        <MapPin className="w-3 h-3 mr-0.5 flex-shrink-0" />
                        <span className="truncate">{property?.location?.address}, {property?.location?.city}</span>
                        {typeof property.distanceMeters === "number" && (
                            <span className="ml-1.5 shrink-0 font-medium text-primary">
                                {formatDistance(property.distanceMeters)}
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-1 mt-1.5">
                        <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                        <span className="text-xs font-semibold text-foreground">
                            {property.averageRating.toFixed(1)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                            ({property.numberOfReviews})
                        </span>
                    </div>
                </div>

                <div className="flex justify-between items-center">
                    <div className="flex gap-2.5 text-muted-foreground text-xs">
                        <span className="flex items-center gap-0.5">
                            <Bed className="w-3.5 h-3.5" />
                            {property.beds}
                        </span>
                        <span className="flex items-center gap-0.5">
                            <Bath className="w-3.5 h-3.5" />
                            {property.baths}
                        </span>
                        <span className="flex items-center gap-0.5">
                            <House className="w-3.5 h-3.5" />
                            {property.squareFeet}
                        </span>
                    </div>

                    <p className="text-sm font-bold text-foreground">
                        {formatNaira(property.pricePerMonth)}
                        <span className="text-muted-foreground text-[10px] font-normal"> /mo</span>
                    </p>
                </div>
            </div>
        </motion.div>
    );
}

export default CardCompact;
