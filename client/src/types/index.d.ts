import { LucideIcon } from "lucide-react";
import { AuthUser } from "aws-amplify/auth";
import { Manager, Tenant, Property, Application } from "./prismaTypes";
import { MotionProps as OriginalMotionProps } from "framer-motion";

declare module "framer-motion" {
  interface MotionProps extends OriginalMotionProps {
    className?: string;
  }
}

declare global {
  enum AmenityEnum {
    WasherDryer = "WasherDryer",
    AirConditioning = "AirConditioning",
    Dishwasher = "Dishwasher",
    HighSpeedInternet = "HighSpeedInternet",
    HardwoodFloors = "HardwoodFloors",
    WalkInClosets = "WalkInClosets",
    Microwave = "Microwave",
    Refrigerator = "Refrigerator",
    Pool = "Pool",
    Gym = "Gym",
    Parking = "Parking",
    PetsAllowed = "PetsAllowed",
    WiFi = "WiFi",
  }

  enum HighlightEnum {
    HighSpeedInternetAccess = "HighSpeedInternetAccess",
    WasherDryer = "WasherDryer",
    AirConditioning = "AirConditioning",
    Heating = "Heating",
    SmokeFree = "SmokeFree",
    CableReady = "CableReady",
    SatelliteTV = "SatelliteTV",
    DoubleVanities = "DoubleVanities",
    TubShower = "TubShower",
    Intercom = "Intercom",
    SprinklerSystem = "SprinklerSystem",
    RecentlyRenovated = "RecentlyRenovated",
    CloseToTransit = "CloseToTransit",
    GreatView = "GreatView",
    QuietNeighborhood = "QuietNeighborhood",
  }

  enum PropertyTypeEnum {
    Rooms = "Rooms",
    Tinyhouse = "Tinyhouse",
    Apartment = "Apartment",
    Villa = "Villa",
    Townhouse = "Townhouse",
    Cottage = "Cottage",
  }

  interface SidebarLinkProps {
    href: string;
    icon: LucideIcon;
    label: string;
  }

  interface PropertyOverviewProps {
    propertyId: number;
  }

  interface ApplicationModalProps {
    isOpen: boolean;
    onClose: () => void;
    propertyId: number;
    /** When provided, the modal opens in edit/resubmit mode prefilled with this application's data */
    existingApplication?: any;
    /** "create" (default) submits a new application; "resubmit" updates and resubmits a denied application */
    mode?: "create" | "resubmit";
  }

  interface ContactWidgetProps {
    onOpenModal: () => void;
  }

  interface MediaGalleryProps {
    images: string[];
    /** Third-party video walkthrough (YouTube/Vimeo). Tab is hidden when absent. */
    videoTourUrl?: string | null;
    /** Third-party 360°/VR tour (Kuula, Matterport, …). Tab is hidden when absent. */
    virtualTourUrl?: string | null;
  }

  interface PropertyDetailsProps {
    propertyId: number;
  }

  interface PropertyOverviewProps {
    propertyId: number;
  }

  interface PropertyLocationProps {
    propertyId: number;
  }

  interface ApplicationCardProps {
    application: Application;
    userType: "manager" | "renter";
    children: React.ReactNode;
  }

  interface CardProps {
    // `availableUnits`, `landlordBadge`, `isOwnershipVerified` and
    // `distanceMeters` are server-side enrichments added by getProperties —
    // not stored Prisma columns. `distanceMeters` is only present when the
    // search included coordinates.
    property: Property & { availableUnits?: number; landlordBadge?: string | null; isOwnershipVerified?: boolean; distanceMeters?: number };
    isFavorite: boolean;
    onFavoriteToggle: () => void;
    showFavoriteButton?: boolean;
    propertyLink?: string;
  }

  interface CardCompactProps {
    property: Property & { availableUnits?: number; landlordBadge?: string | null; isOwnershipVerified?: boolean; distanceMeters?: number };
    isFavorite: boolean;
    onFavoriteToggle: () => void;
    showFavoriteButton?: boolean;
    propertyLink?: string;
  }

  interface HeaderProps {
    title: string;
    subTitle: string;
    /** Optional right-aligned action area (e.g. export buttons). */
    action?: React.ReactNode;
  }

  interface NavbarProps {
    isDashboard: boolean;
  }

  interface AppSidebarProps {
    userType: "manager" | "tenant" | "admin" | "landlord";
    adminTier?:
      | "SuperAdmin"
      | "Admin"
      | "FinanceAdmin"
      | "SupportAdmin"
      | "PropertyOps"
      | "ContentModerator"
      | "SupportAgent";
  }

  interface SettingsFormProps {
    initialData: SettingsFormData;
    onSubmit: (data: SettingsFormData) => Promise<void>;
    userType: "manager" | "tenant" | "landlord";
    cognitoId?: string;
    profileImageUrl?: string;
    verificationTier?: "unverified" | "profile_complete" | "id_verified" | "verified_agent" | "expired";
  }

  interface User {
    cognitoInfo: AuthUser;
    userInfo: Tenant | Manager;
    userRole: JsonObject | JsonPrimitive | JsonArray;
  }
}

export {};
