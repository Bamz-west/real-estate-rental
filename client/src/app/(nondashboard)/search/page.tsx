"use client";

import { NAVBAR_HEIGHT } from "@/lib/constants";
import { useAppDispatch, useAppSelector } from "@/state/redux";
import { useSearchParams } from "next/navigation";
import FiltersBar from "./FiltersBar";
import FiltersFull from "./FiltersFull";
import Map from "./Map";
import { Suspense, useEffect, useState } from "react";
import { cleanParams } from "@/lib/utils";
import { setFilters } from "@/state";
import Listings from "./Listings";
import { List, MapIcon } from "lucide-react";

const SearchPageContent = () => {
    const searchParams = useSearchParams();
    const dispatch = useAppDispatch();
    const isFiltersFullOpen = useAppSelector(
        (state) => state.global.isFiltersFullOpen
    );
    const [mobileView, setMobileView] = useState<"list" | "map">("list");

    useEffect(() => {
        const initialFilters = Array.from(searchParams.entries()).reduce((acc: any, [key, value]) => {
            if (key === "priceRange" || key === "squareFeet") {
                acc[key] = value.split(",").map((v) => (v === "" ? null : Number(v)))
            } else if (key === "coordinates") {
                acc[key] = value.split(",").map(Number)
            } else {
                acc[key] = value === "any" ? null : value;
            }

            return acc;
        }, {});

        const cleanedFilters = cleanParams(initialFilters);
        dispatch(setFilters(cleanedFilters));
    }, []); // eslint-disable-line react-hooks/exhaustive-deps


    return (
        <div
            className="w-full mx-auto px-3 sm:px-5 flex flex-col overflow-hidden"
            style={{
                height: `calc(100vh - ${NAVBAR_HEIGHT}px)`
            }}
        >
            <FiltersBar />

            {/* Mobile toggle: List / Map */}
            <div className="flex md:hidden gap-1 mb-2">
                <button
                    onClick={() => setMobileView("list")}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                        mobileView === "list"
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground"
                    }`}
                >
                    <List className="w-4 h-4" />
                    Properties
                </button>
                <button
                    onClick={() => setMobileView("map")}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                        mobileView === "map"
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground"
                    }`}
                >
                    <MapIcon className="w-4 h-4" />
                    Map
                </button>
            </div>

            <div className="flex justify-between flex-1 min-h-0 gap-3 mb-5">
                <div
                    className={`h-full overflow-auto transition-all duration-300 ease-in-out hidden md:block ${
                        isFiltersFullOpen
                        ? "w-3/12 opacity-100 visible"
                        : "w-0 opacity-0 invisible"
                    }`}
                >
                    <FiltersFull />
                </div>

                {/* Desktop: always show map. Mobile: only when map tab active */}
                <div className={`${mobileView === "map" ? "flex" : "hidden"} md:flex flex-1`}>
                    <Map />
                </div>

                {/* Desktop: always show listings. Mobile: only when list tab active */}
                <div className={`${mobileView === "list" ? "flex" : "hidden"} md:flex basis-full md:basis-4/12 overflow-y-auto`}>
                    <Listings />
                </div>
            </div>
        </div>
    );
}

const SearchPage = () => (
    <Suspense>
        <SearchPageContent />
    </Suspense>
);

export default SearchPage;
