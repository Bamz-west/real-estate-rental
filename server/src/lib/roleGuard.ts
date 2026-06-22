import { prisma } from "./prisma";

// ─── CROSS-ROLE EXCLUSIVITY GUARD ───────────────────────────
// Defense-in-depth against role self-assignment (audit CRITICAL-1).
//
// Authorization for tenant/manager/landlord is driven by the Cognito
// `custom:role` claim. If that attribute is ever writable by the user (a
// common Cognito misconfiguration), a tenant could flip their claim to
// "manager"/"landlord" and then create the matching profile to capture
// payouts. We can't fix the Cognito attribute from application code, but we
// can refuse to let a single Cognito identity hold more than one money/role
// profile: if a sub already has a profile under a different role, block the
// creation of a second one.
//
// The primary control remains making `custom:role` read-only in the Cognito
// app client. This is the server-side backstop.

export type ProfileRole = "tenant" | "manager" | "landlord";

/**
 * Returns the name of a conflicting profile role if `cognitoId` already exists
 * under a role other than `intended`, otherwise null.
 */
export async function findConflictingProfileRole(
  cognitoId: string,
  intended: ProfileRole
): Promise<ProfileRole | null> {
  const [tenant, manager, landlord] = await Promise.all([
    intended === "tenant" ? null : prisma.tenant.findUnique({ where: { cognitoId }, select: { cognitoId: true } }),
    intended === "manager" ? null : prisma.manager.findUnique({ where: { cognitoId }, select: { cognitoId: true } }),
    intended === "landlord" ? null : prisma.landlord.findUnique({ where: { cognitoId }, select: { cognitoId: true } }),
  ]);

  if (tenant) return "tenant";
  if (manager) return "manager";
  if (landlord) return "landlord";
  return null;
}
