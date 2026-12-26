import { prisma } from "./prisma";

const GRACE_PERIOD_DAYS = 30;

interface DeletionResult {
  success: boolean;
  error?: string;
  scheduledFor?: Date;
}

export async function scheduleAccountDeletion(
  authId: string,
  userType: "tenant" | "manager" | "landlord",
  requestedBy: string,
  reason?: string
): Promise<DeletionResult> {
  if (userType === "tenant") {
    const activeLeases = await prisma.lease.findFirst({
      where: {
        tenantAuthId: authId,
        endDate: { gte: new Date() },
      },
    });
    if (activeLeases) {
      return { success: false, error: "Cannot delete account with active leases" };
    }
  }

  if (userType === "manager") {
    const managedProps = await prisma.property.findFirst({
      where: {
        managerAuthId: authId,
        leases: { some: { endDate: { gte: new Date() } } },
      },
    });
    if (managedProps) {
      return { success: false, error: "Cannot delete account while managing properties with active leases" };
    }
  }

  if (userType === "landlord") {
    const ownedProps = await prisma.property.findFirst({
      where: {
        landlordAuthId: authId,
        leases: { some: { endDate: { gte: new Date() } } },
      },
    });
    if (ownedProps) {
      return { success: false, error: "Cannot delete account while owning properties with active tenants" };
    }
  }

  const existing = await prisma.accountDeletion.findFirst({
    where: { authId, status: "Scheduled" },
  });
  if (existing) {
    return { success: true, scheduledFor: existing.scheduledFor };
  }

  const scheduledFor = new Date();
  scheduledFor.setDate(scheduledFor.getDate() + GRACE_PERIOD_DAYS);

  const model = userType === "tenant" ? prisma.tenant :
                userType === "manager" ? prisma.manager :
                prisma.landlord;

  await (model as any).update({
    where: { authId },
    data: {
      deletedAt: new Date(),
      deletionReason: reason || "User requested",
      deletionScheduledAt: scheduledFor,
    },
  });

  await prisma.accountDeletion.create({
    data: {
      authId,
      userType,
      requestedBy,
      reason: reason || "User requested",
      scheduledFor,
    },
  });

  return { success: true, scheduledFor };
}

export async function cancelAccountDeletion(
  authId: string,
  userType: "tenant" | "manager" | "landlord"
): Promise<DeletionResult> {
  const deletion = await prisma.accountDeletion.findFirst({
    where: { authId, status: "Scheduled" },
  });

  if (!deletion) {
    return { success: false, error: "No scheduled deletion found" };
  }

  const model = userType === "tenant" ? prisma.tenant :
                userType === "manager" ? prisma.manager :
                prisma.landlord;

  await (model as any).update({
    where: { authId },
    data: {
      deletedAt: null,
      deletionReason: null,
      deletionScheduledAt: null,
    },
  });

  await prisma.accountDeletion.update({
    where: { id: deletion.id },
    data: { status: "Cancelled", cancelledAt: new Date() },
  });

  return { success: true };
}

export async function executeAccountDeletion(
  authId: string,
  userType: "tenant" | "manager" | "landlord"
): Promise<DeletionResult> {
  const deletionRecord = await prisma.accountDeletion.findFirst({
    where: { authId, status: "Scheduled" },
  });

  if (!deletionRecord) {
    return { success: false, error: "No scheduled deletion found" };
  }

  const anonymizedEmail = `deleted-${authId.slice(0, 8)}@havyn.ng`;
  const anonymizedName = "Deleted User";

  if (userType === "tenant") {
    await prisma.tenant.update({
      where: { authId },
      data: {
        name: anonymizedName,
        email: anonymizedEmail,
        phoneNumber: "0000000000",
        profileImageUrl: null,
        currentAddress: null,
        isVerified: false,
        ninVerified: false,
        verificationDocUrl: null,
        verificationStatus: "deleted",
        signatureUrl: null,
        smileJobId: null,
        smileUserId: null,
        smileResultCode: null,
        smileResultText: null,
        smileConfidence: null,
      },
    });

    await prisma.savedSearch.deleteMany({ where: { tenantAuthId: authId } });
    await prisma.notification.deleteMany({ where: { userAuthId: authId } });
  }

  if (userType === "manager") {
    await prisma.manager.update({
      where: { authId },
      data: {
        name: anonymizedName,
        email: anonymizedEmail,
        phoneNumber: "0000000000",
        profileImageUrl: null,
        isVerified: false,
        agencyName: null,
        agencyLicense: null,
        verificationDocUrl: null,
        verificationStatus: "deleted",
        signatureUrl: null,
        smileJobId: null,
        smileUserId: null,
        smileResultCode: null,
        smileResultText: null,
        smileConfidence: null,
      },
    });

    await prisma.notification.deleteMany({ where: { userAuthId: authId } });
  }

  if (userType === "landlord") {
    await prisma.landlord.update({
      where: { authId },
      data: {
        name: anonymizedName,
        email: anonymizedEmail,
        phoneNumber: "0000000000",
        profileImageUrl: null,
        isVerified: false,
        nin: null,
        ninVerified: false,
        verificationDocUrl: null,
        verificationStatus: "deleted",
        signatureUrl: null,
        smileJobId: null,
        smileUserId: null,
        smileResultCode: null,
        smileResultText: null,
        smileConfidence: null,
      },
    });

    await prisma.notification.deleteMany({ where: { userAuthId: authId } });
  }

  await prisma.accountDeletion.update({
    where: { id: deletionRecord.id },
    data: { status: "Anonymized", anonymizedAt: new Date() },
  });

  return { success: true };
}

export async function getDeletionStatus(
  authId: string
): Promise<{ status: string; scheduledFor?: Date } | null> {
  const deletion = await prisma.accountDeletion.findFirst({
    where: { authId, status: "Scheduled" },
    orderBy: { createdAt: "desc" },
  });

  if (!deletion) return null;
  return { status: deletion.status, scheduledFor: deletion.scheduledFor };
}
