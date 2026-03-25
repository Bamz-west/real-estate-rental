import {
  Wifi,
  Waves,
  Dumbbell,
  Car,
  PawPrint,
  Thermometer,
  Maximize,
  Phone,
  Hammer,
  Bus,
  Mountain,
  VolumeX,
  Home,
  Building,
  Castle,
  LucideIcon,
  Zap,
  Droplets,
  Shield,
  Grid3X3,
  Layers,
  Gauge,
  Camera,
  Fence,
  Sparkles,
  UtensilsCrossed,
  DoorOpen,
  Trees,
  Eye,
  Users,
  ParkingCircle,
  CookingPot,
  Columns3,
  Building2,
  Hotel,
  Landmark,
  LayoutGrid,
} from "lucide-react";

// ─── Lagos Property Types ───
export enum PropertyTypeEnum {
  SelfContain = "SelfContain",
  MiniFlat = "MiniFlat",
  Flat = "Flat",
  Apartment = "Apartment",
  Duplex = "Duplex",
  Terrace = "Terrace",
  Bungalow = "Bungalow",
  Penthouse = "Penthouse",
  Villa = "Villa",
  SharedApartment = "SharedApartment",
  BQ = "BQ",
  Rooms = "Rooms",
}

export const PropertyTypeLabels: Record<PropertyTypeEnum, string> = {
  SelfContain: "Self Contain",
  MiniFlat: "Mini Flat",
  Flat: "Flat",
  Apartment: "Apartment",
  Duplex: "Duplex",
  Terrace: "Terrace",
  Bungalow: "Bungalow",
  Penthouse: "Penthouse",
  Villa: "Villa",
  SharedApartment: "Shared Apartment",
  BQ: "Boys Quarter",
  Rooms: "Rooms",
};

export const PropertyTypeIcons: Record<PropertyTypeEnum, LucideIcon> = {
  SelfContain: DoorOpen,
  MiniFlat: Home,
  Flat: Building,
  Apartment: Building2,
  Duplex: Columns3,
  Terrace: LayoutGrid,
  Bungalow: Home,
  Penthouse: Hotel,
  Villa: Castle,
  SharedApartment: Users,
  BQ: Landmark,
  Rooms: Home,
};

// ─── Lagos Amenities ───
export enum AmenityEnum {
  Generator = "Generator",
  BoreholeWater = "BoreholeWater",
  SecurityGuard = "SecurityGuard",
  TiledFloors = "TiledFloors",
  POPCeiling = "POPCeiling",
  PrepaidMeter = "PrepaidMeter",
  CCTV = "CCTV",
  BoyQuarter = "BoyQuarter",
  GatedEstate = "GatedEstate",
  Serviced = "Serviced",
  AirConditioning = "AirConditioning",
  WasherDryer = "WasherDryer",
  HighSpeedInternet = "HighSpeedInternet",
  WiFi = "WiFi",
  Gym = "Gym",
  Pool = "Pool",
  Parking = "Parking",
  PetsAllowed = "PetsAllowed",
  Microwave = "Microwave",
  Refrigerator = "Refrigerator",
  Balcony = "Balcony",
  FurnishedKitchen = "FurnishedKitchen",
}

export const AmenityLabels: Record<AmenityEnum, string> = {
  Generator: "24hr Generator",
  BoreholeWater: "Borehole Water",
  SecurityGuard: "Security Guard",
  TiledFloors: "Tiled Floors",
  POPCeiling: "POP Ceiling",
  PrepaidMeter: "Prepaid Meter",
  CCTV: "CCTV",
  BoyQuarter: "Boys Quarter",
  GatedEstate: "Gated Estate",
  Serviced: "Serviced",
  AirConditioning: "Air Conditioning",
  WasherDryer: "Washer & Dryer",
  HighSpeedInternet: "High Speed Internet",
  WiFi: "WiFi",
  Gym: "Gym",
  Pool: "Swimming Pool",
  Parking: "Parking",
  PetsAllowed: "Pets Allowed",
  Microwave: "Microwave",
  Refrigerator: "Refrigerator",
  Balcony: "Balcony",
  FurnishedKitchen: "Furnished Kitchen",
};

export const AmenityIcons: Record<AmenityEnum, LucideIcon> = {
  Generator: Zap,
  BoreholeWater: Droplets,
  SecurityGuard: Shield,
  TiledFloors: Grid3X3,
  POPCeiling: Layers,
  PrepaidMeter: Gauge,
  CCTV: Camera,
  BoyQuarter: Home,
  GatedEstate: Fence,
  Serviced: Sparkles,
  AirConditioning: Thermometer,
  WasherDryer: Waves,
  HighSpeedInternet: Wifi,
  WiFi: Wifi,
  Gym: Dumbbell,
  Pool: Waves,
  Parking: Car,
  PetsAllowed: PawPrint,
  Microwave: UtensilsCrossed,
  Refrigerator: Thermometer,
  Balcony: Maximize,
  FurnishedKitchen: CookingPot,
};

// ─── Lagos Highlights ───
export enum HighlightEnum {
  HighSpeedInternetAccess = "HighSpeedInternetAccess",
  WasherDryer = "WasherDryer",
  AirConditioning = "AirConditioning",
  CloseToTransit = "CloseToTransit",
  GreatView = "GreatView",
  QuietNeighborhood = "QuietNeighborhood",
  RecentlyRenovated = "RecentlyRenovated",
  SmokeFree = "SmokeFree",
  Intercom = "Intercom",
  TiledFloors = "TiledFloors",
  MarbleFinish = "MarbleFinish",
  PopCeiling = "PopCeiling",
  AllRoomsEnSuite = "AllRoomsEnSuite",
  FamilyFriendly = "FamilyFriendly",
  GatedCompound = "GatedCompound",
  EstateLiving = "EstateLiving",
  WaterFrontView = "WaterFrontView",
  SereneEnvironment = "SereneEnvironment",
  AmpleParking = "AmpleParking",
  FittedKitchen = "FittedKitchen",
}

export const HighlightLabels: Record<HighlightEnum, string> = {
  HighSpeedInternetAccess: "High Speed Internet",
  WasherDryer: "Washer & Dryer",
  AirConditioning: "Air Conditioning",
  CloseToTransit: "Close to Transit",
  GreatView: "Great View",
  QuietNeighborhood: "Quiet Neighborhood",
  RecentlyRenovated: "Recently Renovated",
  SmokeFree: "Smoke Free",
  Intercom: "Intercom",
  TiledFloors: "Tiled Floors",
  MarbleFinish: "Marble Finish",
  PopCeiling: "POP Ceiling",
  AllRoomsEnSuite: "All Rooms En-Suite",
  FamilyFriendly: "Family Friendly",
  GatedCompound: "Gated Compound",
  EstateLiving: "Estate Living",
  WaterFrontView: "Water Front View",
  SereneEnvironment: "Serene Environment",
  AmpleParking: "Ample Parking",
  FittedKitchen: "Fitted Kitchen",
};

export const HighlightIcons: Record<HighlightEnum, LucideIcon> = {
  HighSpeedInternetAccess: Wifi,
  WasherDryer: Waves,
  AirConditioning: Thermometer,
  CloseToTransit: Bus,
  GreatView: Mountain,
  QuietNeighborhood: VolumeX,
  RecentlyRenovated: Hammer,
  SmokeFree: Trees,
  Intercom: Phone,
  TiledFloors: Grid3X3,
  MarbleFinish: Sparkles,
  PopCeiling: Layers,
  AllRoomsEnSuite: DoorOpen,
  FamilyFriendly: Users,
  GatedCompound: Fence,
  EstateLiving: Building2,
  WaterFrontView: Eye,
  SereneEnvironment: Trees,
  AmpleParking: ParkingCircle,
  FittedKitchen: CookingPot,
};

// ─── Nigeria Cities & Neighborhoods ───

export interface CityConfig {
  name: string;
  state: string;
  coordinates: [number, number]; // [lng, lat]
  image: string;
  gradient: string; // fallback gradient when image is unavailable
  zones: Record<string, string[]>;
}

export const NIGERIAN_CITIES: Record<string, CityConfig> = {
  Lagos: {
    name: "Lagos",
    state: "Lagos",
    coordinates: [3.3792, 6.5244],
    image: "/cities/lagos.jpg",
    gradient: "from-blue-600 via-cyan-500 to-teal-400",
    zones: {
      Island: [
        "Victoria Island", "Ikoyi", "Lekki Phase 1", "Lekki Phase 2",
        "Ajah", "Banana Island", "Eko Atlantic",
      ],
      Mainland: [
        "Ikeja", "Surulere", "Yaba", "Gbagada", "Magodo",
        "Maryland", "Ojodu Berger", "Ogba", "Ilupeju", "Festac", "Amuwo-Odofin",
      ],
      Suburban: [
        "Ikorodu", "Badagry", "Epe", "Sangotedo", "Abijo", "Awoyaya",
      ],
    },
  },
  Abuja: {
    name: "Abuja",
    state: "FCT",
    coordinates: [7.4951, 9.0579],
    image: "/cities/abuja.jpg",
    gradient: "from-emerald-600 via-green-500 to-lime-400",
    zones: {
      Central: [
        "Maitama", "Asokoro", "Wuse", "Wuse 2", "Garki",
        "Central Business District", "Guzape", "Jabi",
      ],
      Suburban: [
        "Gwarinpa", "Kubwa", "Lugbe", "Karu", "Nyanya",
        "Life Camp", "Utako", "Katampe",
      ],
    },
  },
  Ibadan: {
    name: "Ibadan",
    state: "Oyo",
    coordinates: [3.9470, 7.3776],
    image: "/cities/ibadan.jpg",
    gradient: "from-amber-600 via-orange-500 to-yellow-400",
    zones: {
      Urban: [
        "Bodija", "Ring Road", "Dugbe", "Challenge", "Mokola",
        "Agodi", "Old Bodija", "New Bodija",
      ],
      Suburban: [
        "Oluyole", "Akobo", "Ojoo", "Apata", "Jericho", "Iyaganku",
      ],
    },
  },
  Abeokuta: {
    name: "Abeokuta",
    state: "Ogun",
    coordinates: [3.3515, 7.1475],
    image: "/cities/abeokuta.jpg",
    gradient: "from-violet-600 via-purple-500 to-fuchsia-400",
    zones: {
      Urban: [
        "Oke-Mosan", "Ibara", "Sapon", "Kuto", "Onikolobo",
        "Adigbe", "Obantoko", "Asero",
      ],
    },
  },
};

// Backwards-compatible: keep LAGOS_NEIGHBORHOODS for existing usage
export const LAGOS_NEIGHBORHOODS = NIGERIAN_CITIES.Lagos.zones;

export const ALL_NEIGHBORHOODS = Object.values(NIGERIAN_CITIES).flatMap((city) =>
  Object.values(city.zones).flat()
);

export const ALL_CITIES = Object.keys(NIGERIAN_CITIES);

// ─── App Constants ───
export const NAVBAR_HEIGHT = 56;

export const DEFAULT_COORDINATES: [number, number] = [3.3792, 6.5244]; // Lagos
export const DEFAULT_LOCATION = "Lagos";
