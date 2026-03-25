import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CustomSelect } from "@/components/ui/custom-select";
import { Slider } from "@/components/ui/slider";
import { AmenityIcons, AmenityLabels, PropertyTypeIcons, PropertyTypeLabels, LAGOS_NEIGHBORHOODS } from "@/lib/constants";
import { cleanParams, cn, formatEnumString, formatNaira } from "@/lib/utils";
import { FiltersState, initialState, setFilters } from "@/state";
import { useAppSelector } from "@/state/redux";
import { debounce } from "lodash";
import { RotateCcw } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useDispatch } from "react-redux";
import LocationSearch from "@/components/LocationSearch";


const FiltersFull = () => {
    const dispatch = useDispatch();
    const router = useRouter();
    const pathname = usePathname();

    const filters = useAppSelector((state) => state.global.filters);
    const isFiltersFullOpen = useAppSelector(
        (state) => state.global.isFiltersFullOpen
    );

    const [localFilters, setLocalFilters] = useState(initialState.filters);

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
    });

    const handleSubmit = () => {
        dispatch(setFilters(localFilters));
        updateUrl(localFilters);
    };

    const handleReset = () => {
        setLocalFilters(initialState.filters);
        dispatch(setFilters(initialState.filters));
        updateUrl(initialState.filters);
    };

    const handleAmenityChange = (amenity: AmenityEnum) => {
        setLocalFilters((prev) => ({
            ...prev,
            amenities: prev.amenities.includes(amenity)
                ? prev.amenities.filter((a) => a !== amenity)
                : [...prev.amenities, amenity]
        }));
    };

    const handleLocationSelect = (location: string, coordinates: [number, number]) => {
        setLocalFilters((prev) => ({
            ...prev,
            location,
            coordinates,
        }));
    };

    if (!isFiltersFullOpen) return null;

    return (
        <div className="bg-card rounded-2xl border border-border/50 px-5 h-full overflow-auto pb-10">
            <div className="flex flex-col space-y-6 pt-2">
                {/* Location */}
                <div>
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Location</h4>

                    <LocationSearch
                        value={localFilters.location}
                        onChange={(val) =>
                            setLocalFilters((prev) => ({
                                ...prev,
                                location: val,
                            }))
                        }
                        onSelect={handleLocationSelect}
                        placeholder="Enter location"
                        variant="compact"
                        inputClassName="border-border/50 focus:border-primary-300 rounded-xl"
                    />
                </div>

                {/* Property Type */}
                <div>
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Property Type</h4>

                    <div className="grid grid-cols-2 gap-2">
                        {Object.entries(PropertyTypeIcons).map(([type, Icon]) => (
                            <div
                                key={type}
                                className={cn(
                                    "flex flex-col items-center justify-center p-3 border rounded-xl cursor-pointer transition-all",
                                    localFilters.propertyType === type
                                        ? "border-primary-700 bg-primary-50 text-primary-700"
                                        : "border-border/50 hover:border-border text-muted-foreground"
                                )}
                                onClick={() =>
                                    setLocalFilters((prev) => ({
                                        ...prev,
                                        propertyType: type as PropertyTypeEnum
                                    }))
                                }
                            >
                                <Icon className="w-5 h-5 mb-1.5" />
                                <span className="text-xs text-center font-medium">{PropertyTypeLabels[type as keyof typeof PropertyTypeLabels] || type}</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* City / Area */}
                <div>
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">City / Area</h4>

                    <CustomSelect
                        value={localFilters.neighborhood || "any"}
                        onValueChange={(value) =>
                            setLocalFilters((prev) => ({ ...prev, neighborhood: value }))
                        }
                        placeholder="Any City / Area"
                        options={[
                            { value: "any", label: "Any City / Area" },
                            ...Object.entries(LAGOS_NEIGHBORHOODS).flatMap(([zone, areas]) =>
                                areas.map((area) => ({ value: area, label: `${area} (${zone})` }))
                            ),
                        ]}
                        triggerClassName="w-full rounded-xl border-border/50"
                    />
                </div>

                {/* Furnished & Serviced */}
                <div className="flex gap-3">
                    <div className="flex-1">
                        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Furnished</h4>

                        <CustomSelect
                            value={localFilters.isFurnished || "any"}
                            onValueChange={(value) =>
                                setLocalFilters((prev) => ({ ...prev, isFurnished: value }))
                            }
                            placeholder="Any"
                            options={[
                                { value: "any", label: "Any" },
                                { value: "true", label: "Furnished" },
                                { value: "false", label: "Unfurnished" },
                            ]}
                            triggerClassName="w-full rounded-xl border-border/50"
                        />
                    </div>

                    <div className="flex-1">
                        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Serviced</h4>

                        <CustomSelect
                            value={localFilters.isServiced || "any"}
                            onValueChange={(value) =>
                                setLocalFilters((prev) => ({ ...prev, isServiced: value }))
                            }
                            placeholder="Any"
                            options={[
                                { value: "any", label: "Any" },
                                { value: "true", label: "Serviced" },
                                { value: "false", label: "Not Serviced" },
                            ]}
                            triggerClassName="w-full rounded-xl border-border/50"
                        />
                    </div>
                </div>

                {/* Price Range */}
                <div>
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Price Range</h4>

                    <Slider
                        min={0}
                        max={5000000}
                        step={50000}
                        value={[
                            localFilters.priceRange[0] ?? 0,
                            localFilters.priceRange[1] ?? 5000000
                        ]}
                        onValueChange={(value: any) =>
                            setLocalFilters((prev) => ({
                                ...prev,
                                priceRange: value as [number, number]
                            }))
                        }
                    />

                    <div className="flex justify-between mt-2">
                        <span className="text-xs text-muted-foreground">{formatNaira(localFilters.priceRange[0] ?? 0)}</span>
                        <span className="text-xs text-muted-foreground">{formatNaira(localFilters.priceRange[1] ?? 5000000)}</span>
                    </div>
                </div>

                {/* Beds and Baths */}
                <div className="flex gap-3">
                    <div className="flex-1">
                        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Beds</h4>

                        <CustomSelect
                            value={localFilters.beds || "any"}
                            onValueChange={(value) =>
                                setLocalFilters((prev) => ({ ...prev, beds: value }))
                            }
                            placeholder="Beds"
                            options={[
                                { value: "any", label: "Any" },
                                { value: "1", label: "1+" },
                                { value: "2", label: "2+" },
                                { value: "3", label: "3+" },
                                { value: "4", label: "4+" },
                            ]}
                            triggerClassName="w-full rounded-xl border-border/50"
                        />
                    </div>

                    <div className="flex-1">
                        <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Baths</h4>

                        <CustomSelect
                            value={localFilters.baths || "any"}
                            onValueChange={(value) =>
                                setLocalFilters((prev) => ({ ...prev, baths: value }))
                            }
                            placeholder="Baths"
                            options={[
                                { value: "any", label: "Any" },
                                { value: "1", label: "1+" },
                                { value: "2", label: "2+" },
                                { value: "3", label: "3+" },
                            ]}
                            triggerClassName="w-full rounded-xl border-border/50"
                        />
                    </div>
                </div>

                {/* Area (sqm) */}
                <div>
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Area (sqm)</h4>

                    <Slider
                        min={0}
                        max={500}
                        step={10}
                        value={[
                            localFilters.squareFeet[0] ?? 0,
                            localFilters.squareFeet[1] ?? 500
                        ]}
                        onValueChange={(value: any) =>
                            setLocalFilters((prev) => ({
                                ...prev,
                                squareFeet: value as [number, number]
                            }))
                        }
                    />

                    <div className="flex justify-between mt-2">
                        <span className="text-xs text-muted-foreground">{localFilters.squareFeet[0] ?? 0} sqm</span>
                        <span className="text-xs text-muted-foreground">{localFilters.squareFeet[1] ?? 500} sqm</span>
                    </div>
                </div>

                {/* Amenities */}
                <div>
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Amenities</h4>

                    <div className="flex flex-wrap gap-2">
                        {Object.entries(AmenityIcons).map(([amenity, Icon]) => (
                            <div
                                key={amenity}
                                className={cn(
                                    "flex items-center space-x-1.5 px-3 py-2 border rounded-xl hover:cursor-pointer transition-all text-sm",
                                    localFilters.amenities.includes(amenity as AmenityEnum)
                                        ? "border-primary-700 bg-primary-50 text-primary-700"
                                        : "border-border/50 text-muted-foreground hover:border-border"
                                )}
                                onClick={() => handleAmenityChange(amenity as AmenityEnum)}
                            >
                                <Icon className="w-4 h-4" />

                                <Label className="hover:cursor-pointer text-xs">
                                    {AmenityLabels[amenity as keyof typeof AmenityLabels] || formatEnumString(amenity)}
                                </Label>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Available From */}
                <div>
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Available From</h4>

                    <Input
                        type="date"
                        value={
                            localFilters.availableFrom !== "any"
                                ? localFilters.availableFrom
                                : ""
                        }
                        onChange={(e) =>
                            setLocalFilters((prev) => ({
                                ...prev,
                                availableFrom: e.target.value ? e.target.value : "any"
                            }))
                        }
                        className="rounded-xl border-border/50"
                    />
                </div>

                {/* Apply and Reset Buttons */}
                <div className="flex gap-3 mt-4 pb-2">
                    <Button
                        onClick={handleSubmit}
                        className="flex-1 bg-primary-700 text-white rounded-xl hover:bg-primary-800 h-11"
                    >
                        Apply Filters
                    </Button>

                    <Button
                        onClick={handleReset}
                        variant={"outline"}
                        className="rounded-xl border-border/50 h-11"
                    >
                        <RotateCcw className="w-4 h-4" />
                    </Button>
                </div>
            </div>
        </div>
    );
}

export default FiltersFull;
