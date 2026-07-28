import * as z from "zod";
import { PropertyTypeEnum } from "@/lib/constants";

export const propertySchema = z.object({
  name: z.string().min(1, "Name is required"),
  description: z.string().min(1, "Description is required"),
  pricePerMonth: z.coerce.number().positive().min(0).int(),
  pricePerAnnum: z.coerce.number().min(0).int().optional(),
  securityDeposit: z.coerce.number().positive().min(0).int(),
  applicationFee: z.coerce.number().positive().min(0).int(),
  serviceFee: z.coerce.number().min(0).int().optional(),
  // Agency fee as a percentage of annual rent, capped at 10% (independent agents).
  agencyFeePct: z.coerce.number().min(0).max(10).optional(),
  legalFee: z.coerce.number().min(0).int().optional(),
  isPetsAllowed: z.boolean(),
  isParkingIncluded: z.boolean(),
  isFurnished: z.boolean().optional(),
  isServiced: z.boolean().optional(),
  photoUrls: z
    .array(z.instanceof(File))
    .min(1, "At least one photo is required"),
  amenities: z.string().min(1, "Amenities are required"),
  highlights: z.string().min(1, "Highlights are required"),
  beds: z.coerce.number().positive().min(0).max(10).int(),
  baths: z.coerce.number().positive().min(0).max(10).int(),
  squareFeet: z.coerce.number().int().positive(),
  totalUnits: z.coerce.number().int().min(1).optional(),
  propertyType: z.nativeEnum(PropertyTypeEnum),
  neighborhood: z.string().optional(),
  address: z.string().min(1, "Address is required"),
  city: z.string().min(1, "City is required"),
  state: z.string().min(1, "State is required"),
  country: z.string().min(1, "Country is required"),
  postalCode: z.string().min(1, "Postal code is required"),
  videoTourUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
  virtualTourUrl: z.string().url("Must be a valid URL").optional().or(z.literal("")),
  // Shortlet fields
  listingMode: z.enum(["LongTerm", "Shortlet", "Both"]).optional(),
  nightlyPrice: z.coerce.number().min(0).optional(),
  minNights: z.coerce.number().int().min(1).optional(),
  maxNights: z.coerce.number().int().min(1).optional(),
  cleaningFee: z.coerce.number().min(0).optional(),
  cautionDeposit: z.coerce.number().min(0).optional(),
  instantBook: z.boolean().optional(),
  checkInTime: z.string().optional(),
  checkOutTime: z.string().optional(),
  houseRules: z.string().optional(),
  cancellationPolicy: z.enum(["Flexible", "Moderate", "Strict", "NonRefundable"]).optional(),
  paymentFrequency: z.enum(["Monthly", "Quarterly", "Biannually", "Annually"]).optional(),
});

export type PropertyFormData = z.infer<typeof propertySchema>;

const nigerianPhoneRegex = /^(\+234|0)[789]\d{9}$/;

export const applicationSchema = z.object({
  // Step 1: Personal Info
  name: z.string().min(1, "Name is required"),
  email: z.string().email("Invalid email address"),
  phoneNumber: z.string().min(6, "Phone number is required"),
  currentAddress: z.string().min(1, "Current address is required"),
  // Step 2: Employment & Income
  employmentStatus: z.enum(["Employed", "SelfEmployed", "Student", "Unemployed", "Retired"], {
    required_error: "Employment status is required",
  }),
  employerName: z.string().optional(),
  monthlyIncome: z.string().min(1, "Income range is required"),
  maritalStatus: z.enum(["Single", "Married", "Divorced", "Widowed", "Other"], {
    required_error: "Marital status is required",
  }),
  // Step 3: Move-in Details
  moveInDate: z.string().min(1, "Move-in date is required"),
  numberOfOccupants: z.coerce.number().int().min(1, "At least 1 occupant").max(20),
  unitsRequested: z.coerce.number().int().min(1).optional(),
  hasPets: z.boolean(),
  petDetails: z.string().optional(),
  preferredLeaseTerm: z.enum(["Monthly", "SixMonths", "OneYear", "TwoYears"], {
    required_error: "Preferred lease term is required",
  }),
  // Step 4: Additional Info
  message: z.string().optional(),
});

export type ApplicationFormData = z.infer<typeof applicationSchema>;

export const settingsSchema = z.object({
  name: z.string().min(1, "Name is required"),
  email: z.string().email("Invalid email address"),
  phoneNumber: z.string().regex(nigerianPhoneRegex, "Enter a valid Nigerian phone number (+234 or 0XX...)"),
  currentAddress: z.string().optional(),
  agencyName: z.string().optional(),
  agencyLicense: z.string().optional(),
});

export type SettingsFormData = z.infer<typeof settingsSchema>;
