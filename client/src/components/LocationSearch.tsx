"use client";

import { useState, useRef, useEffect, useCallback, forwardRef, useImperativeHandle } from "react";
import { Search, MapPin, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface LocationResult {
  id: string;
  text: string;
  place_name: string;
  center: [number, number]; // [lng, lat]
}

export interface LocationSearchHandle {
  /** Geocode the current input value and fire onSelect — lets an external
   * button submit the search without synthesizing keyboard events. */
  search: () => void;
}

interface LocationSearchProps {
  value: string;
  onChange: (value: string) => void;
  onSelect: (location: string, coordinates: [number, number]) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  variant?: "hero" | "compact";
}

const MAPBOX_TOKEN = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN;

// Nigeria bounding box: [lng_min, lat_min, lng_max, lat_max]
const NIGERIA_BBOX = "2.6917,4.2406,14.6801,13.8659";

const LocationSearch = forwardRef<LocationSearchHandle, LocationSearchProps>(function LocationSearch({
  value,
  onChange,
  onSelect,
  placeholder = "Search city, area, or address...",
  className,
  inputClassName,
  variant = "compact",
}, ref) {
  const [suggestions, setSuggestions] = useState<LocationResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  const fetchSuggestions = useCallback(async (query: string) => {
    if (!query.trim() || query.trim().length < 2) {
      setSuggestions([]);
      setIsOpen(false);
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
          query
        )}.json?access_token=${MAPBOX_TOKEN}&country=ng&autocomplete=true&fuzzyMatch=true&limit=5&types=place,locality,neighborhood,address&bbox=${NIGERIA_BBOX}`
      );
      const data = await response.json();

      if (data.features?.length > 0) {
        setSuggestions(data.features);
        setIsOpen(true);
        setActiveIndex(-1);
      } else {
        setSuggestions([]);
        setIsOpen(false);
      }
    } catch {
      setSuggestions([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleInputChange = (val: string) => {
    onChange(val);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      fetchSuggestions(val);
    }, 300);
  };

  const handleSelect = (result: LocationResult) => {
    const [lng, lat] = result.center;
    onChange(result.text);
    onSelect(result.text, [lng, lat]);
    setIsOpen(false);
    setSuggestions([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen || suggestions.length === 0) {
      if (e.key === "Enter") {
        e.preventDefault();
        handleManualSearch();
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(prev + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(prev - 1, -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeIndex >= 0) {
        handleSelect(suggestions[activeIndex]);
      } else {
        handleManualSearch();
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
    }
  };

  const handleManualSearch = async () => {
    if (!value.trim()) return;
    setIsOpen(false);

    try {
      const response = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
          value
        )}.json?access_token=${MAPBOX_TOKEN}&country=ng&fuzzyMatch=true&limit=1&bbox=${NIGERIA_BBOX}`
      );
      const data = await response.json();

      if (data.features?.length > 0) {
        const [lng, lat] = data.features[0].center;
        onSelect(value, [lng, lat]);
      }
    } catch (error) {
      console.error("Location search error:", error);
    }
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Cleanup debounce
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  useImperativeHandle(ref, () => ({ search: handleManualSearch }));

  const isHero = variant === "hero";

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <div className="relative">
        <Search
          className={cn(
            "absolute left-3 top-1/2 -translate-y-1/2 text-gray-400",
            isHero ? "w-5 h-5 left-4" : "w-4 h-4"
          )}
        />
        <input
          type="text"
          value={value}
          onChange={(e) => handleInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => suggestions.length > 0 && setIsOpen(true)}
          placeholder={placeholder}
          className={cn(
            "w-full",
            isHero
              ? // Hero variant renders inside HeroSection's white pill container,
                // so the input itself stays flat — and light-scheme — in both
                // themes: no border, bg, or dark-mode override.
                "pl-11 h-14 rounded-full border-0 bg-transparent text-gray-900 placeholder:text-gray-500 text-base focus:outline-none"
              : "pl-9 h-9 rounded-full border border-input bg-white dark:bg-input/30 text-foreground text-[13px] font-medium placeholder:text-muted-foreground hover:border-ring/40 focus:border-ring/40 focus:outline-none transition-colors",
            inputClassName
          )}
        />
        {isLoading && (
          <Loader2
            className={cn(
              "absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-muted-foreground",
              isHero ? "w-5 h-5" : "w-4 h-4"
            )}
          />
        )}
      </div>

      {/* Suggestions dropdown */}
      {isOpen && suggestions.length > 0 && (
        <div
          className={cn(
            "absolute z-50 w-full mt-1 bg-card border border-border rounded-xl shadow-lg overflow-hidden",
            isHero && "rounded-2xl shadow-2xl"
          )}
        >
          {suggestions.map((result, index) => (
            <button
              key={result.id}
              type="button"
              onClick={() => handleSelect(result)}
              className={cn(
                "w-full flex items-start gap-3 px-4 py-3 text-left transition-colors cursor-pointer",
                index === activeIndex
                  ? "bg-primary/10 text-foreground"
                  : "hover:bg-muted/50 text-foreground",
                index < suggestions.length - 1 && "border-b border-border/30"
              )}
            >
              <MapPin className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{result.text}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {result.place_name}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});

export default LocationSearch;
