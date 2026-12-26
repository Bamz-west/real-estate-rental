import { prisma } from "./prisma";

// ─── CROSS-ROLE EXCLUSIVITY GUARD ───────────────────────────
// Defense-in-depth against role self-assignment (audit CRITICAL-1).
//
// Authorization for tenant/manager/landlord is driven by the Supabase
// `app_metadata.role` claim. Users cannot write app_metadata themselves (only
// the service-role key and the sign-up trigger in supabase/auth-setup.sql
// can), but if that ever changed, a tenant could flip their role to
// "manager"/"landlord" and then create the matching profile to capture
// payouts. So we also refuse to let a single auth identity hold more than one
// money/role profile: if a user id already has a profile under a different
// role, block the creation of a second one.
//
// The primary control is that the role lives only in app_metadata. This is
// the server-side backstop.

export type ProfileRole = "tenant" | "manager" | "landlord";

/**
 * Returns the name of a conflicting profile role if `authId` already exists
 * under a role other than `intended`, otherwise null.
 */
export async function findConflictingProfileRole(
  authId: string,
  intended: ProfileRole
): Promise<ProfileRole | null> {
  const [tenant, manager, landlord] = await Promise.all([
    intended === "tenant" ? null : prisma.tenant.findUnique({ where: { authId }, select: { authId: true } }),
    intended === "manager" ? null : prisma.manager.findUnique({ where: { authId }, select: { authId: true } }),
    intended === "landlord" ? null : prisma.landlord.findUnique({ where: { authId }, select: { authId: true } }),
  ]);

  if (tenant) return "tenant";
  if (manager) return "manager";
  if (landlord) return "landlord";
  return null;
}
