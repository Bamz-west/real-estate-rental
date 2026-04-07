"use client"

import { useGetAuthUserQuery, useGetPropertyQuery } from "@/state/api";
import { useParams } from "next/navigation";
import ImagePreviews from "./ImagePreviews";
import PropertyOverview from "./PropertyOverview";
import PropertyDetails from "./PropertyDetails";
import PropertyLocation from "./PropertyLocation";
import PropertyReviews from "./PropertyReviews";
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

    return (
        <div className="bg-background min-h-screen">
            <ImagePreviews
                images={["/singlelisting-2.jpg", "/singlelisting-3.jpg"]}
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
