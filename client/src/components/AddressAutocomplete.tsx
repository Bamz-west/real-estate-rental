"use client";

import { useState, useRef, useEffect } from "react";
import { MapPin, Loader2 } from "lucide-react";
import { fetchAuthSession } from "aws-amplify/auth";

const isDevBypass = process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === "true";

interface Prediction {
  place_id: string;
  description: string;
}

interface PlaceDetails {
  formattedAddress: string;
  latitude: number;
  longitude: number;
  address: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
}

interface AddressAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onSelect?: (details: PlaceDetails) => void;
  placeholder?: string;
  className?: string;
}

export default function AddressAutocomplete({
  value,
  onChange,
  onSelect,
  placeholder = "Start typing an address...",
  className = "",
}: AddressAutocompleteProps) {
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const fetchPredictions = async (input: string) => {
    if (input.length < 3) {
      setPredictions([]);
      return;
    }

    setLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (isDevBypass) {
        const raw = localStorage.getItem("dev_user");
        if (raw) {
          const devUser = JSON.parse(raw);
          headers["x-dev-user-id"] = devUser.id;
          headers["x-dev-user-role"] = devUser.role;
        }
      } else {
        const session = await fetchAuthSession();
        const idToken = session.tokens?.idToken;
        if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
      }
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/places/autocomplete?input=${encodeURIComponent(input)}`,
        { headers }
      );
      const data = await res.json();
      setPredictions(data.predictions || []);
      setIsOpen(true);
    } catch {
      setPredictions([]);
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (val: string) => {
    onChange(val);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchPredictions(val), 300);
  };

  const handleSelect = async (prediction: Prediction) => {
    setIsOpen(false);
    onChange(prediction.description);

    if (!onSelect) return;

    try {
      const headers: Record<string, string> = {};
      if (isDevBypass) {
        const raw = localStorage.getItem("dev_user");
        if (raw) {
          const devUser = JSON.parse(raw);
          headers["x-dev-user-id"] = devUser.id;
          headers["x-dev-user-role"] = devUser.role;
        }
      } else {
        const session = await fetchAuthSession();
        const idToken = session.tokens?.idToken;
        if (idToken) headers["Authorization"] = `Bearer ${idToken}`;
      }
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL}/places/details?place_id=${prediction.place_id}`,
        { headers }
      );
      const details: PlaceDetails = await res.json();
      onSelect(details);
    } catch {
      // Silently fail — address text is still set
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          type="text"
          value={value}
          onChange={(e) => handleInputChange(e.target.value)}
          onFocus={() => predictions.length > 0 && setIsOpen(true)}
          placeholder={placeholder}
          className={`w-full pl-9 pr-8 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 ${className}`}
        />
        {loading && (
          <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground animate-spin" />
        )}
      </div>

      {isOpen && predictions.length > 0 && (
        <ul className="absolute z-50 mt-1 w-full bg-card border border-border rounded-lg shadow-lg max-h-48 overflow-y-auto">
          {predictions.map((p) => (
            <li
              key={p.place_id}
              onClick={() => handleSelect(p)}
              className="px-3 py-2.5 text-sm cursor-pointer hover:bg-muted transition-colors flex items-start gap-2"
            >
              <MapPin className="w-3.5 h-3.5 mt-0.5 text-muted-foreground shrink-0" />
              <span>{p.description}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
