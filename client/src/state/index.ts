import { createSlice, PayloadAction } from "@reduxjs/toolkit";
import { DEFAULT_COORDINATES, DEFAULT_LOCATION } from "@/lib/constants";

export interface FiltersState {
  location: string;
  beds: string;
  baths: string;
  propertyType: string;
  amenities: string[];
  availableFrom: string;
  priceRange: [number, number] | [null, null];
  squareFeet: [number, number] | [null, null];
  coordinates: [number, number];
  neighborhood: string;
  isFurnished: string;
  isServiced: string;
  listingMode: string;
  checkIn: string;
  checkOut: string;
}

interface InitialStateTypes {
  filters: FiltersState;
  isFiltersFullOpen: boolean;
  viewMode: "grid" | "list";
}

export const initialState: InitialStateTypes = {
  filters: {
    location: DEFAULT_LOCATION,
    beds: "any",
    baths: "any",
    propertyType: "any",
    amenities: [],
    availableFrom: "any",
    priceRange: [null, null],
    squareFeet: [null, null],
    coordinates: DEFAULT_COORDINATES,
    neighborhood: "any",
    isFurnished: "any",
    isServiced: "any",
    listingMode: "any",
    checkIn: "",
    checkOut: "",
  },
  isFiltersFullOpen: false,
  viewMode: "grid"
};

export const globalSlice = createSlice({
  name: "global",
  initialState,
  reducers: {
    setFilters: (state, action: PayloadAction<Partial<FiltersState>>) => {
      state.filters = {...state.filters, ...action.payload};
    },
    toggleFiltersFullOpen: (state) => {
      state.isFiltersFullOpen = !state.isFiltersFullOpen;
    },
    setViewMode: (state, action: PayloadAction<"grid" | "list">) => {
      state.viewMode = action.payload;
    }
  },
});

export const {
  setFilters,
  toggleFiltersFullOpen,
  setViewMode
} = globalSlice.actions;

export default globalSlice.reducer;
