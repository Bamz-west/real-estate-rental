import { prisma } from "./prisma";

// ─── DSAR / "EXPORT MY DATA" (NDPR / GDPR data portability) ───
// Assembles every record tied to a user's authId into a single structured
// bundle. Read-only. Designed so a data subject (or an admin acting on their
// behalf) can download a complete, portable copy of their personal data.
//
// BigInt/Date values are JSON-serialized by the caller's res.json(); we keep
// the shapes plain so the export is human-readable.

export type ExportUserType = "tenant" | "manager" | "landlord";

export async function buildUserDataExport(
  authId: string,
  userType: ExportUserType
): Promise<Record<string, unknown>> {
  const common = {
    exportedAt: new Date().toISOString(),
    subject: { authId, userType },
    notice:
      "This file contains the personal data Havyn holds that is associated with your account. " +
      "Financial and audit records required for legal/accounting retention may persist after account deletion.",
  };

  // Records that key off the user regardless of role.
  const [notifications, supportTickets, auditTouchpoints] = await Promise.all([
    prisma.notification.findMany({ where: { userAuthId: authId }, orderBy: { createdAt: "desc" } }),
    prisma.supportTicket.findMany({
      where: { creatorAuthId: authId },
      include: { replies: true },
      orderBy: { createdAt: "desc" },
    }),
    // Audit rows where THIS user was the actor (their own actions only).
    prisma.auditLog.findMany({
      where: { actorId: authId },
      orderBy: { id: "desc" },
      take: 1000,
      select: { id: true, eventTime: true, action: true, entityType: true, entityId: true },
    }),
  ]);

  const auditSerialized = auditTouchpoints.map((a) => ({ ...a, id: a.id.toString() }));

  if (userType === "tenant") {
    const [profile, applications, leases, bookings, reviews, maintenance, refunds, savedSearches] =
      await Promise.all([
        prisma.tenant.findUnique({ where: { authId } }),
        prisma.application.findMany({ where: { tenantAuthId: authId } }),
        prisma.lease.findMany({
          where: { tenantAuthId: authId },
          include: { payments: true, property: { select: { name: true } } },
        }),
        prisma.booking.findMany({ where: { tenantAuthId: authId } }),
        prisma.review.findMany({ where: { tenantAuthId: authId } }),
        prisma.maintenanceRequest.findMany({ where: { tenantAuthId: authId } }),
        prisma.refund.findMany({ where: { tenantAuthId: authId } }),
        prisma.savedSearch.findMany({ where: { tenantAuthId: authId } }),
      ]);

    return {
      ...common,
      profile,
      applications,
      leases,
      bookings,
      reviews,
      maintenanceRequests: maintenance,
      refunds,
      savedSearches,
      notifications,
      supportTickets,
      activityLog: auditSerialized,
    };
  }

  if (userType === "manager") {
    const [profile, properties, subscriptions, payoutAccounts] = await Promise.all([
      prisma.manager.findUnique({ where: { authId } }),
      prisma.property.findMany({ where: { managerAuthId: authId }, select: { id: true, name: true, postedDate: true } }),
      prisma.subscription.findMany({ where: { managerAuthId: authId } }),
      prisma.payoutAccount.findMany({ where: { authId } }),
    ]);
    return {
      ...common,
      profile,
      properties,
      subscriptions,
      payoutAccounts,
      notifications,
      supportTickets,
      activityLog: auditSerialized,
    };
  }

  // landlord
  const [profile, properties, subscriptions, payoutAccounts, ownershipVerifications] = await Promise.all([
    prisma.landlord.findUnique({ where: { authId } }),
    prisma.property.findMany({ where: { landlordAuthId: authId }, select: { id: true, name: true, postedDate: true } }),
    prisma.landlordSubscription.findMany({ where: { landlordAuthId: authId } }),
    prisma.payoutAccount.findMany({ where: { authId } }),
    prisma.ownershipVerification.findMany({ where: { landlordAuthId: authId } }),
  ]);
  return {
    ...common,
    profile,
    properties,
    subscriptions,
    payoutAccounts,
    ownershipVerifications,
    notifications,
    supportTickets,
    activityLog: auditSerialized,
  };
}
