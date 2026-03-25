import { Tenant, Manager, Landlord } from "@prisma/client";

export type VerificationTier = "unverified" | "profile_complete" | "id_verified" | "verified_agent" | "expired";

interface CompletenessResult {
  complete: boolean;
  missing: string[];
}

export function isTenantProfileComplete(tenant: Tenant): CompletenessResult {
  const missing: string[] = [];
  if (!tenant.name?.trim()) missing.push("name");
  if (!tenant.email?.trim()) missing.push("email");
  if (!tenant.phoneNumber?.trim()) missing.push("phoneNumber");
  return { complete: missing.length === 0, missing };
}

export function isManagerProfileComplete(manager: Manager): CompletenessResult {
  const missing: string[] = [];
  if (!manager.name?.trim()) missing.push("name");
  if (!manager.email?.trim()) missing.push("email");
  if (!manager.phoneNumber?.trim()) missing.push("phoneNumber");
  return { complete: missing.length === 0, missing };
}

export function getTenantVerificationTier(tenant: Tenant): VerificationTier {
  if (tenant.verificationStatus === "expired") return "expired";
  if (tenant.ninVerified || tenant.isVerified) return "id_verified";
  if (isTenantProfileComplete(tenant).complete) return "profile_complete";
  return "unverified";
}

export function getManagerVerificationTier(manager: Manager): VerificationTier {
  if (manager.verificationStatus === "expired") return "expired";
  if (manager.isVerified) return "verified_agent";
  if (isManagerProfileComplete(manager).complete) return "profile_complete";
  return "unverified";
}

export function isLandlordProfileComplete(landlord: Landlord): CompletenessResult {
  const missing: string[] = [];
  if (!landlord.name?.trim()) missing.push("name");
  if (!landlord.email?.trim()) missing.push("email");
  if (!landlord.phoneNumber?.trim()) missing.push("phoneNumber");
  return { complete: missing.length === 0, missing };
}

export function getLandlordVerificationTier(landlord: Landlord): VerificationTier {
  if (landlord.verificationStatus === "expired") return "expired";
  if (landlord.ninVerified || landlord.isVerified) return "id_verified";
  if (isLandlordProfileComplete(landlord).complete) return "profile_complete";
  return "unverified";
}
