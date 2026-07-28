"use client"

import { useGetAuthUserQuery, useGetPropertyQuery } from "@/state/api";
import { useParams } from "next/navigation";
import MediaGallery from "./MediaGallery";
import PropertyOverview from "./PropertyOverview";
import PropertyDetails from "./PropertyDetails";
import dynamic from "next/dynamic";
import PropertyReviews from "./PropertyReviews";

// Defers mapbox-gl (the heaviest client dependency) until the listing page
// renders — it's below the fold here anyway.
const PropertyLocation = dynamic(() => import("./PropertyLocation"), {
    ssr: false,
    loading: () => <div className="h-64 rounded-xl bg-muted/40 animate-pulse" />,
});
import { useState } from "react";
import ContactWidget from "./ContactWidget";
import BookingWidget from "./BookingWidget";
import ApplicationModal from "./ApplicationModal";

const SingleListing = () => {
    const { id } = useParams();
    const propertyId = Number(id);
    const { data: authUser } = useGetAuthUserQuery();
    const { data: property } = useGetPropertyQuery(propertyId);

    const [isModalOpen, setIsModalOpen] = useState(false);

    const isShortlet = property?.listingMode === "Shortlet" || property?.listingMode === "Both";

    // Use the property's own uploaded photos. Fall back to a placeholder only
    // when a listing genuinely has none — never to another property's images.
    const galleryImages =
        property?.photoUrls && property.photoUrls.length > 0
            ? property.photoUrls
            : ["/placeholder.jpg"];

    return (
        <div className="bg-background min-h-screen">
            <MediaGallery
                images={galleryImages}
                videoTourUrl={property?.videoTourUrl}
                virtualTourUrl={property?.virtualTourUrl}
            />

            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
                <div className="flex flex-col lg:flex-row gap-8">
                    <div className="flex-1 order-2 lg:order-1 space-y-10">
                        <PropertyOverview propertyId={propertyId} />

                        <PropertyDetails propertyId={propertyId} />

                        <PropertyLocation propertyId={propertyId} />

                        <PropertyReviews propertyId={propertyId} />
                    </div>

                    <div className="lg:w-80 order-1 lg:order-2 lg:sticky lg:top-24 lg:self-start">
                        {isShortlet ? (
                            <BookingWidget />
                        ) : (
                            <ContactWidget onOpenModal={() => setIsModalOpen(true)} />
                        )}
                    </div>
                </div>
            </div>

            {authUser && authUser.userRole === "tenant" && !isShortlet && (
                <ApplicationModal
                    isOpen={isModalOpen}
                    onClose={() => setIsModalOpen(false)}
                    propertyId={propertyId}
                />
            )}
        </div>
    );
}

export default SingleListing;
