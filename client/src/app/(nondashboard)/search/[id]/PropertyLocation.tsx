import { useGetPropertyQuery } from "@/state/api";
import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { Compass, MapPin } from "lucide-react";

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN as string;

const PropertyLocation = ({ propertyId }: PropertyLocationProps) => {
    const mapContainerRef = useRef<HTMLDivElement | null>(null);
    const { data: property, isError, isLoading } = useGetPropertyQuery(propertyId);

    useEffect(() => {
        if (isLoading || isError || !property) return;

        // if (!mapContainerRef.current) return;

        const map = new mapboxgl.Map({
            container: mapContainerRef.current!,
            style: "mapbox://styles/mapbox/streets-v12",
            center: [
                property.location.coordinates.longitude,
                property.location.coordinates.latitude
            ],
            zoom: 14
        });

        const marker = new mapboxgl.Marker()
            .setLngLat([
                property.location.coordinates.longitude,
                property.location.coordinates.latitude
            ])
            .addTo(map);

        const markerElement = marker.getElement();
        const path = markerElement.querySelector("path[fill='#3FB1CE']");

        if (path) path.setAttribute("fill", "000000");

        return () => map.remove();
    }, [isLoading, isError, property]);

    if (isLoading) return (
        <div className="py-16">
            <div className="h-[300px] rounded-lg bg-muted flex items-center justify-center">
                <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
            </div>
        </div>
    );

    if(isError || !property) {
        return <>Property not Found</>
    };

    return (
        <div className="py-16">
            <h3 className="text-xl font-semibold text-primary-800 dark:text-primary-100">
                Map and Location
            </h3>

            <div className="flex justify-between items-center text-sm text-muted-foreground mt-2">
                <div className="flex items-center text-muted-foreground">
                    <MapPin className="w-4 h-4 mr-1 text-foreground" />

                    Property Address:
                    <span className="ml-2 font-semibold text-foreground">
                        {property.location?.address || "Address not available"}
                    </span>
                </div>

                <a
                    href={`https://maps.google.com/?q=${encodeURIComponent(
                        property.location?.address || ""
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex justify-between items-center hover:underline gap-2 text-primary-600"
                >
                    <Compass className="w-5 h-5" />

                    Get Directions
                </a>
            </div>

            <div
                className="relative mt-4 h-[300px] rounded-lg overflow-hidden"
                ref={mapContainerRef}
            />
        </div>
    );
}

export default PropertyLocation;