import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { useAppSelector } from "@/state/redux";
import { useGetPropertiesQuery } from "@/state/api";
import { Property } from "@/types/prismaTypes";

mapboxgl.accessToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN as string;

const Map = () => {
    const mapContainerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<mapboxgl.Map | null>(null);
    const markersRef = useRef<mapboxgl.Marker[]>([]);
    const filters = useAppSelector((state) => state.global.filters);

    // The map is not paginated — it should show everything in the searched area,
    // not just the first page's worth. 50 is the server's per-request ceiling.
    const { data, isLoading, isError } = useGetPropertiesQuery({ ...filters, limit: 50 });
    const properties = data?.properties;

    // Initialize map once container is available and data has loaded
    useEffect(() => {
        if (isLoading || !mapContainerRef.current || mapRef.current) return;

        const map = new mapboxgl.Map({
            container: mapContainerRef.current,
            style: "mapbox://styles/mapbox/streets-v12",
            center: filters.coordinates || [3.3792, 6.5244],
            zoom: 12,
        });

        map.on("load", () => map.resize());
        mapRef.current = map;

        return () => {
            map.remove();
            mapRef.current = null;
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isLoading]);

    // Update center when coordinates change
    useEffect(() => {
        if (mapRef.current && filters.coordinates) {
            mapRef.current.flyTo({ center: filters.coordinates, zoom: 13 });
        }
    }, [filters.coordinates]);

    // Update markers when properties change
    useEffect(() => {
        if (!mapRef.current || !properties) return;

        markersRef.current.forEach((m) => m.remove());
        markersRef.current = [];

        properties.forEach((property) => {
            const marker = createPropertyMarker(property, mapRef.current!);
            const path = marker.getElement().querySelector("path[fill='#3FB1CE']");
            if (path) path.setAttribute("fill", "000000");
            markersRef.current.push(marker);
        });
    }, [properties]);

    if (isLoading) return (
        <div className="w-full md:basis-5/12 md:grow relative rounded-xl bg-muted flex items-center justify-center min-h-[300px]">
            <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
        </div>
    )
    if (isError || !properties) return (
        <div className="w-full md:basis-5/12 md:grow relative rounded-xl bg-muted flex items-center justify-center min-h-[300px]">
            <p className="text-sm text-muted-foreground">Unable to load map</p>
        </div>
    );

    return (
        <div className="w-full md:basis-5/12 md:grow relative rounded-xl min-h-[300px]">
            <div
                className="map-container rounded-xl"
                ref={mapContainerRef}
                style={{ height: "100%", width: "100%" }}
            />
        </div>
    );
};

const createPropertyMarker = (property: Property, map: mapboxgl.Map) => {
    const marker = new mapboxgl.Marker()
        .setLngLat([
            property.location.coordinates.longitude,
            property.location.coordinates.latitude
        ])
        .setPopup(
            new mapboxgl.Popup().setHTML(
                `<div class="marker-popup">
                    <div class="marker-popup-image"></div>
                    <div>
                        <a href="/search/${property.id}" target="_blank" class="marker-popup-title">${property.name}</a>
                        <p class="marker-popup-price">₦${property.pricePerMonth?.toLocaleString()} <span class="marker-popup-price-unit">/ month</span></p>
                    </div>
                </div>`
            )
        )
        .addTo(map);
    return marker;
}

export default Map;
