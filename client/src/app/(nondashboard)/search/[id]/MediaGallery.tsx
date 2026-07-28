"use client";

import { ChevronLeft, ChevronRight, Camera, Video, Box } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { getEmbedUrl, getVirtualTourEmbedUrl } from "@/lib/videoUtils";

type MediaTab = "photos" | "video" | "tour";

/**
 * Listing media viewer: photos, plus a video walkthrough and a 360° tour when
 * the agent has supplied them.
 *
 * The embeds are deliberately mounted only while their tab is open. A 360° tour
 * pulls tens of megabytes of tiles on load, and most of our traffic is on
 * metered mobile data — nobody should pay for a tour they didn't ask to see.
 */
const MediaGallery = ({ images, videoTourUrl, virtualTourUrl }: MediaGalleryProps) => {
    const [currentImageIndex, setCurrentImageIndex] = useState(0);
    const [activeTab, setActiveTab] = useState<MediaTab>("photos");

    // Resolve here rather than at render: a link from a platform we don't embed
    // should not produce an empty tab.
    const videoEmbed = videoTourUrl ? getEmbedUrl(videoTourUrl) : null;
    const tourEmbed = virtualTourUrl ? getVirtualTourEmbedUrl(virtualTourUrl) : null;

    const tabs: { key: MediaTab; label: string; icon: typeof Camera }[] = [
        { key: "photos", label: `Photos (${images.length})`, icon: Camera },
        ...(videoEmbed ? [{ key: "video" as const, label: "Video", icon: Video }] : []),
        ...(tourEmbed ? [{ key: "tour" as const, label: "360° Tour", icon: Box }] : []),
    ];

    const handlePrev = () =>
        setCurrentImageIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));

    const handleNext = () =>
        setCurrentImageIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));

    return (
        <div className="relative h-[250px] sm:h-[350px] lg:h-[450px] w-full bg-muted">
            {activeTab === "photos" && (
                <>
                    {images.map((image, index) => (
                        <div
                            key={image}
                            className={`absolute inset-0 transition-opacity duration-500 ease-in-out ${
                                index === currentImageIndex ? "opacity-100" : "opacity-0"
                            }`}
                        >
                            <Image
                                src={image}
                                alt={`Property image ${index + 1}`}
                                fill
                                priority={index === 0}
                                sizes="100vw"
                                className="object-cover"
                            />
                        </div>
                    ))}

                    {images.length > 1 && (
                        <>
                            <button
                                onClick={handlePrev}
                                className="absolute left-3 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 backdrop-blur-sm rounded-full p-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                                aria-label="Previous image"
                            >
                                <ChevronLeft className="w-5 h-5 text-white" />
                            </button>

                            <button
                                onClick={handleNext}
                                className="absolute right-3 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 backdrop-blur-sm rounded-full p-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                                aria-label="Next image"
                            >
                                <ChevronRight className="w-5 h-5 text-white" />
                            </button>

                            <div className="absolute bottom-4 right-4 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-sm text-white text-xs font-medium">
                                {currentImageIndex + 1} / {images.length}
                            </div>
                        </>
                    )}
                </>
            )}

            {activeTab === "video" && videoEmbed && (
                <iframe
                    src={videoEmbed}
                    title="Video tour"
                    className="absolute inset-0 w-full h-full bg-black"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                />
            )}

            {activeTab === "tour" && tourEmbed && (
                <iframe
                    src={tourEmbed}
                    title="360° virtual tour"
                    className="absolute inset-0 w-full h-full bg-black"
                    // The tour is third-party code. It needs scripts and its own
                    // origin (WebGL + tile storage) but nothing else from us.
                    sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"
                    allow="accelerometer; gyroscope; magnetometer; xr-spatial-tracking; fullscreen; vr"
                    allowFullScreen
                />
            )}

            {/* Only worth showing when there is somewhere else to go. */}
            {tabs.length > 1 && (
                <div className="absolute top-4 left-4 flex gap-1.5 p-1 rounded-full bg-black/40 backdrop-blur-md">
                    {tabs.map(({ key, label, icon: Icon }) => (
                        <button
                            key={key}
                            onClick={() => setActiveTab(key)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                                activeTab === key
                                    ? "bg-white text-foreground"
                                    : "text-white/90 hover:bg-white/15"
                            }`}
                        >
                            <Icon className="w-3.5 h-3.5" />
                            {label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default MediaGallery;
