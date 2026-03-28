import { FiltersState, setFilters, setViewMode, toggleFiltersFullOpen } from "@/state";
import { useAppSelector } from "@/state/redux";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useDispatch } from "react-redux";
import { debounce } from "lodash";
import { cleanParams, cn, formatPriceValue } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Filter, Grid, List, Sparkles, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { CustomSelect } from "@/components/ui/custom-select";
import { PropertyTypeIcons, PropertyTypeLabels } from "@/lib/constants";
import { useParseSearchQueryMutation } from "@/state/api";
import LocationSearch from "@/components/LocationSearch";

const FiltersBar = () => {
    const dispatch = useDispatch();
    const router = useRouter();
    const pathname = usePathname();

    const filters = useAppSelector((state) => state.global.filters);
    const viewMode = useAppSelector((state) => state.global.viewMode);
    const isFiltersFullOpen = useAppSelector(
        (state) => state.global.isFiltersFullOpen
    );

    const [searchInput, setSearchInput] = useState(filters.location);
    const [nlpInput, setNlpInput] = useState("");
    const [parseSearchQuery, { isLoading: parsingNlp }] = useParseSearchQueryMutation();

    const updateUrl = debounce((newFilters: FiltersState) => {
        const cleanFilters = cleanParams(newFilters);

        const updatedSearchParams = new URLSearchParams();

        Object.entries(cleanFilters).forEach(([key, value]) => {
            updatedSearchParams.set(
                key,
                Array.isArray(value) ? value.join(",") : value.toString()
            )
        });

        router.push(`${pathname}?${updatedSearchParams.toString()}`);
    }, 500);

    const handleFilterChange = (
        key: string,
        value: any,
        isMin: boolean | null,
    ) => {
        let newValue = value;

        if (key === "priceRange" || key === "squareFeet") {
            const currentArrayRange = [...filters[key]];

            if (isMin !== null) {
                const index = isMin ? 0 : 1;
                currentArrayRange[index] = value === "any" ? null : Number(value);
            }

            newValue = currentArrayRange;
        } else if (key === "coordinates") {
            newValue = value === "any" ? [0,0] : value.map(Number);
        } else {
            newValue = value === "any" ? "any" : value;
        }

        const newFilters = {...filters, [key]: newValue};
        dispatch(setFilters(newFilters));
        updateUrl(newFilters);
    };

    const handleLocationSelect = (location: string, coordinates: [number, number]) => {
        dispatch(setFilters({ location, coordinates }));
        setSearchInput(location);
        updateUrl({ ...filters, location, coordinates });
    };

    const handleNlpSearch = async () => {
        if (!nlpInput.trim()) return;
        try {
            const parsed = await parseSearchQuery({ query: nlpInput.trim() }).unwrap();
            const newFilters: Partial<FiltersState> = {};
            if (parsed.beds && parsed.beds !== "any") newFilters.beds = String(parsed.beds);
            if (parsed.baths && parsed.baths !== "any") newFilters.baths = String(parsed.baths);
            if (parsed.propertyType && parsed.propertyType !== "any") newFilters.propertyType = parsed.propertyType;
            if (parsed.neighborhood && parsed.neighborhood !== "any") newFilters.neighborhood = parsed.neighborhood;
            if (parsed.isFurnished && parsed.isFurnished !== "any") newFilters.isFurnished = parsed.isFurnished;
            if (parsed.isServiced && parsed.isServiced !== "any") newFilters.isServiced = parsed.isServiced;
            if (parsed.priceRange) {
                newFilters.priceRange = [parsed.priceRange[0] ?? null, parsed.priceRange[1] ?? null];
            }
            if (parsed.location) {
                newFilters.location = parsed.location;
                setSearchInput(parsed.location);
            }
            dispatch(setFilters(newFilters));
            updateUrl({ ...filters, ...newFilters });
            setNlpInput("");
        } catch {}
    };

    return (
        <div className="flex flex-wrap items-center justify-between gap-2 w-full py-3">
            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2">
                {/* All Filters */}
                <Button
                    variant="outline"
                    size="sm"
                    className={cn(
                        "gap-1.5 rounded-xl border-primary-400 hover:bg-primary-500 hover:text-primary-100",
                        isFiltersFullOpen && "bg-primary-700 text-primary-100"
                    )}
                    onClick={() => dispatch(toggleFiltersFullOpen())}
                >
                    <Filter className="w-4 h-4" />
                    <span className="hidden sm:inline">Filters</span>
                </Button>

                {/* AI Natural Language Search */}
                <div className="flex items-center flex-1 sm:flex-none min-w-0">
                    <Input
                        placeholder="Try: 2 bed flat in Lekki under 2M"
                        value={nlpInput}
                        onChange={(e) => setNlpInput(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleNlpSearch()}
                        className="w-full sm:w-52 rounded-l-xl rounded-r-none border-primary-400 border-r-0 h-9 text-sm"
                    />
                    <Button
                        onClick={handleNlpSearch}
                        disabled={parsingNlp || !nlpInput.trim()}
                        size="sm"
                        className="rounded-r-xl rounded-l-none border-l-0 border-primary-400 shadow-none border hover:bg-primary-700 hover:text-primary-50 h-9"
                    >
                        {parsingNlp ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            <Sparkles className="w-4 h-4" />
                        )}
                    </Button>
                </div>

                {/* Search Location */}
                <div className="hidden md:block">
                    <LocationSearch
                        value={searchInput}
                        onChange={setSearchInput}
                        onSelect={handleLocationSelect}
                        placeholder="Search location"
                        variant="compact"
                        inputClassName="w-40"
                    />
                </div>

                {/* Price Range */}
                <div className="gap-1 hidden xl:flex">
                    <CustomSelect
                        value={filters.priceRange[0]?.toString() || "any"}
                        onValueChange={(value) => handleFilterChange("priceRange", value, true)}
                        placeholder="Min Price"
                        options={[
                            { value: "any", label: "Any Min Price" },
                            ...[200000, 500000, 1000000, 1500000, 2000000, 3000000, 5000000].map((price) => ({
                                value: price.toString(),
                                label: price >= 1000000 ? `₦${price / 1000000}M+` : `₦${price / 1000}k+`,
                            })),
                        ]}
                        triggerClassName="w-22 rounded-xl border-primary-400 h-9 text-sm"
                    />
                    <CustomSelect
                        value={filters.priceRange[1]?.toString() || "any"}
                        onValueChange={(value) => handleFilterChange("priceRange", value, false)}
                        placeholder="Max Price"
                        options={[
                            { value: "any", label: "Any Max Price" },
                            ...[500000, 1000000, 2000000, 3000000, 5000000, 10000000].map((price) => ({
                                value: price.toString(),
                                label: price >= 1000000 ? `₦${price / 1000000}M` : `₦${price / 1000}k`,
                            })),
                        ]}
                        triggerClassName="w-22 rounded-xl border-primary-400 h-9 text-sm"
                    />
                </div>

                {/* Beds and Baths */}
                <div className="hidden xl:flex gap-1">
                    <CustomSelect
                        value={filters.beds}
                        onValueChange={(value) => handleFilterChange("beds", value, null)}
                        placeholder="Beds"
                        options={[
                            { value: "any", label: "Any Beds" },
                            { value: "1", label: "1+ bed" },
                            { value: "2", label: "2+ beds" },
                            { value: "3", label: "3+ beds" },
                            { value: "4", label: "4+ beds" },
                        ]}
                        triggerClassName="w-24 rounded-xl border-primary-400 h-9 text-sm"
                    />
                    <CustomSelect
                        value={filters.baths}
                        onValueChange={(value) => handleFilterChange("baths", value, null)}
                        placeholder="Baths"
                        options={[
                            { value: "any", label: "Any Baths" },
                            { value: "1", label: "1+ bath" },
                            { value: "2", label: "2+ baths" },
                            { value: "3", label: "3+ baths" },
                        ]}
                        triggerClassName="w-24 rounded-xl border-primary-400 h-9 text-sm"
                    />
                </div>

                {/* Listing Mode */}
                <div className="hidden lg:block">
                    <CustomSelect
                        value={filters.listingMode || "any"}
                        onValueChange={(value) => handleFilterChange("listingMode", value, null)}
                        placeholder="Listing Type"
                        options={[
                            { value: "any", label: "All Listings" },
                            { value: "LongTerm", label: "Long-Term Rental" },
                            { value: "Shortlet", label: "Shortlet" },
                        ]}
                        triggerClassName="w-32 rounded-xl border-primary-400 h-9 text-sm"
                    />
                </div>

                {/* Shortlet Dates */}
                {(filters.listingMode === "Shortlet" || filters.listingMode === "Both") && (
                    <div className="hidden lg:flex items-center gap-2">
                        <input
                            type="date"
                            value={filters.checkIn || ""}
                            onChange={(e) => handleFilterChange("checkIn", e.target.value, null)}
                            placeholder="Check-in"
                            className="w-32 rounded-xl border border-primary-400 h-9 text-sm px-2 bg-background"
                            min={new Date().toISOString().split("T")[0]}
                        />
                        <span className="text-xs text-muted-foreground">to</span>
                        <input
                            type="date"
                            value={filters.checkOut || ""}
                            onChange={(e) => handleFilterChange("checkOut", e.target.value, null)}
                            placeholder="Check-out"
                            className="w-32 rounded-xl border border-primary-400 h-9 text-sm px-2 bg-background"
                            min={filters.checkIn || new Date().toISOString().split("T")[0]}
                        />
                    </div>
                )}

                {/* Property Type */}
                <div className="hidden lg:block">
                    <CustomSelect
                        value={filters.propertyType || "any"}
                        onValueChange={(value) => handleFilterChange("propertyType", value, null)}
                        placeholder="Home Type"
                        options={[
                            { value: "any", label: "Any Property" },
                            ...Object.keys(PropertyTypeIcons).map((type) => ({
                                value: type,
                                label: PropertyTypeLabels[type as keyof typeof PropertyTypeLabels] || type,
                            })),
                        ]}
                        triggerClassName="w-32 rounded-xl border-primary-400 h-9 text-sm"
                    />
                </div>
            </div>

            {/* View Mode */}
            <div className="flex items-center">
                <div className="flex border rounded-xl">
                    <Button
                        variant="ghost"
                        size="sm"
                        className={cn(
                            "px-2.5 py-1 rounded-none rounded-l-xl hover:bg-primary-600 hover:text-primary-50",
                            viewMode === "list" ? "bg-primary-700 text-primary-50" : ""
                        )}
                        onClick={() => dispatch(setViewMode("list"))}
                    >
                        <List className="h-4 w-4" />
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        className={cn(
                            "px-2.5 py-1 rounded-none rounded-r-xl hover:bg-primary-600 hover:text-primary-50",
                            viewMode === "grid" ? "bg-primary-700 text-primary-50" : ""
                        )}
                        onClick={() => dispatch(setViewMode("grid"))}
                    >
                        <Grid className="h-4 w-4" />
                    </Button>
                </div>
            </div>
        </div>
    );
}

export default FiltersBar;