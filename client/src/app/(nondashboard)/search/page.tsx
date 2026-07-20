"use client";

import { NAVBAR_HEIGHT } from "@/lib/constants";
import { useAppDispatch, useAppSelector } from "@/state/redux";
import { useSearchParams } from "next/navigation";
import FiltersBar from "./FiltersBar";
import FiltersFull from "./FiltersFull";
import dynamic from "next/dynamic";
import { Suspense, useEffect, useState } from "react";

// mapbox-gl is by far the heaviest client dependency — load it only when the
// search page actually renders, never in the shared bundle or on the server.
const Map = dynamic(() => import("./Map"), {
    ssr: false,
    loading: () => (
        <div className="w-full h-full flex items-center justify-center bg-muted/40 rounded-xl">
            <div className="w-6 h-6 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
        </div>
    ),
});
import { cleanParams } from "@/lib/utils";
import { setFilters, toggleFiltersFullOpen } from "@/state";
import Listings from "./Listings";
import { List, MapIcon } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";

const SearchPageContent = () => {
    const searchParams = useSearchParams();
    const dispatch = useAppDispatch();
    const isFiltersFullOpen = useAppSelector(
        (state) => state.global.isFiltersFullOpen
    );
    const [mobileView, setMobileView] = useState<"list" | "map">("list");
    const isMobile = useIsMobile();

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
            className="w-full mx-auto px-3 sm:px-5 flex flex-col overflow-hidden bg-muted/40"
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

                {/* Desktop: always show map. Mobile: only when map tab active.
                    Wrapped as a defined panel so it reads as an elevated surface
                    on the soft canvas rather than bleeding into the page. */}
                <div className={`${mobileView === "map" ? "flex" : "hidden"} md:flex flex-1 rounded-2xl overflow-hidden border border-border shadow-sm`}>
                    <Map />
                </div>

                {/* Desktop: always show listings. Mobile: only when list tab active.
                    Cards sit directly on the soft canvas (no outer panel) so each
                    white card reads as its own surface — avoids cards-in-a-card. */}
                <div className={`${mobileView === "list" ? "flex" : "hidden"} md:flex basis-full md:basis-4/12 overflow-y-auto`}>
                    <Listings />
                </div>
            </div>

            {/* Mobile: full filters live in a slide-up sheet. On desktop the
                same `isFiltersFullOpen` flag widens the left column instead, so
                the sheet is gated on `isMobile` and never opens there. */}
            <Sheet
                open={isMobile && isFiltersFullOpen}
                onOpenChange={(open) => {
                    if (!open && isFiltersFullOpen) dispatch(toggleFiltersFullOpen());
                }}
            >
                <SheetContent
                    side="bottom"
                    className="h-[85vh] rounded-t-2xl p-0 md:hidden flex flex-col"
                >
                    <SheetHeader className="px-4 pt-4 pb-3 border-b border-border shrink-0">
                        <SheetTitle>Filters</SheetTitle>
                    </SheetHeader>
                    <div className="flex-1 overflow-y-auto px-2 py-2">
                        <FiltersFull />
                    </div>
                </SheetContent>
            </Sheet>
        </div>
    );
}

const SearchPage = () => (
    <Suspense>
        <SearchPageContent />
    </Suspense>
);

export default SearchPage;
