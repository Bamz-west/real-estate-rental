import { z } from "zod";

// ─── Tenant Schemas ───
// phoneNumber is intentionally lax on create: account bootstrap fires before
// the user has filled in their profile. The profile-completion flow (see
// server/src/lib/profileCompleteness.ts) gates features until it's set.
export const createTenantSchema = z.object({
  cognitoId: z.string().min(1),
  name: z.string().min(1).max(100),
  email: z.string().email(),
  phoneNumber: z.string().max(20).optional().default(""),
});

export const updateTenantSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  email: z.string().email().optional(),
  phoneNumber: z.string().min(6).max(20).optional(),
  profileImageUrl: z.string().url().optional(),
  currentAddress: z.string().max(500).optional(),
});

// ─── Manager Schemas ───
export const createManagerSchema = z.object({
  cognitoId: z.string().min(1),
  name: z.string().min(1).max(100),
  email: z.string().email(),
  phoneNumber: z.string().max(20).optional().default(""),
});

export const updateManagerSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  email: z.string().email().optional(),
  phoneNumber: z.string().min(6).max(20).optional(),
  profileImageUrl: z.string().url().optional(),
  agencyName: z.string().max(200).optional(),
  agencyLicense: z.string().max(100).optional(),
});

// ─── Landlord Schemas ───
export const createLandlordSchema = z.object({
  cognitoId: z.string().min(1),
  name: z.string().min(1).max(100),
  email: z.string().email(),
  phoneNumber: z.string().max(20).optional().default(""),
});

export const updateLandlordSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  email: z.string().email().optional(),
  phoneNumber: z.string().min(6).max(20).optional(),
  profileImageUrl: z.string().url().optional(),
});

// ─── Application Schemas ───
// status and tenantCognitoId are never accepted from the client — they are
// determined by the server (status = "Pending", tenantCognitoId = req.user.id).
export const createApplicationSchema = z.object({
  applicationDate: z.string().or(z.date()),
  propertyId: z.number().int().positive(),
  name: z.string().min(1).max(100),
  email: z.string().email(),
  phoneNumber: z.string().min(6).max(20),
  message: z.string().max(1000).optional(),
  // Enhanced fields
  employmentStatus: z.enum(["Employed", "SelfEmployed", "Student", "Unemployed", "Retired"]).optional(),
  employerName: z.string().max(200).optional(),
  monthlyIncome: z.string().max(50).optional(),
  moveInDate: z.string().optional(),
  numberOfOccupants: z.number().int().min(1).max(20).optional(),
  hasPets: z.boolean().optional(),
  petDetails: z.string().max(500).optional(),
  currentAddress: z.string().max(500).optional(),
  preferredLeaseTerm: z.enum(["Monthly", "SixMonths", "OneYear", "TwoYears"]).optional(),
  unitsRequested: z.number().int().min(1).max(100).optional(),
});

export const updateApplicationStatusSchema = z.object({
  status: z.enum(["Pending", "Denied", "Approved"]),
  rejectionReason: z.string().optional(),
});

// ─── Property Query Schemas ───
export const getPropertiesQuerySchema = z.object({
  favoriteIds: z.string().optional(),
  priceMin: z.string().optional(),
  priceMax: z.string().optional(),
  beds: z.string().optional(),
  baths: z.string().optional(),
  propertyType: z.string().optional(),
  squareFeetMin: z.string().optional(),
  squareFeetMax: z.string().optional(),
  amenities: z.string().optional(),
  availableFrom: z.string().optional(),
  latitude: z.string().optional(),
  longitude: z.string().optional(),
  location: z.string().optional(),
  neighborhood: z.string().optional(),
  isFurnished: z.string().optional(),
  isServiced: z.string().optional(),
  listingMode: z.string().optional(),
  nightlyPriceMin: z.string().optional(),
  nightlyPriceMax: z.string().optional(),
  page: z.string().optional(),
  limit: z.string().optional(),
});

// ─── Validation Middleware ───
export function validateBody(schema: z.ZodSchema) {
  return (req: any, res: any, next: any) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        message: "Validation error",
        errors: result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }
    req.body = result.data;
    next();
  };
}

export function validateQuery(schema: z.ZodSchema) {
  return (req: any, res: any, next: any) => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      return res.status(400).json({
        message: "Validation error",
        errors: result.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }
    next();
  };
}
