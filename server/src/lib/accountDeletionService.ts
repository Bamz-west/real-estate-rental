import { prisma } from "./prisma";

const GRACE_PERIOD_DAYS = 30;

interface DeletionResult {
  success: boolean;
  error?: string;
  scheduledFor?: Date;
}

export async function scheduleAccountDeletion(
  cognitoId: string,
  userType: "tenant" | "manager" | "landlord",
  requestedBy: string,
  reason?: string
): Promise<DeletionResult> {
  if (userType === "tenant") {
    const activeLeases = await prisma.lease.findFirst({
      where: {
        tenantCognitoId: cognitoId,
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
        managerCognitoId: cognitoId,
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
        landlordCognitoId: cognitoId,
        leases: { some: { endDate: { gte: new Date() } } },
      },
    });
    if (ownedProps) {
      return { success: false, error: "Cannot delete account while owning properties with active tenants" };
    }
  }

  const existing = await prisma.accountDeletion.findFirst({
    where: { cognitoId, status: "Scheduled" },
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
    where: { cognitoId },
    data: {
      deletedAt: new Date(),
      deletionReason: reason || "User requested",
      deletionScheduledAt: scheduledFor,
    },
  });

  await prisma.accountDeletion.create({
    data: {
      cognitoId,
      userType,
      requestedBy,
      reason: reason || "User requested",
      scheduledFor,
    },
  });

  return { success: true, scheduledFor };
}

export async function cancelAccountDeletion(
  cognitoId: string,
  userType: "tenant" | "manager" | "landlord"
): Promise<DeletionResult> {
  const deletion = await prisma.accountDeletion.findFirst({
    where: { cognitoId, status: "Scheduled" },
  });

  if (!deletion) {
    return { success: false, error: "No scheduled deletion found" };
  }

  const model = userType === "tenant" ? prisma.tenant :
                userType === "manager" ? prisma.manager :
                prisma.landlord;

  await (model as any).update({
    where: { cognitoId },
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
  cognitoId: string,
  userType: "tenant" | "manager" | "landlord"
): Promise<DeletionResult> {
  const deletionRecord = await prisma.accountDeletion.findFirst({
    where: { cognitoId, status: "Scheduled" },
  });

  if (!deletionRecord) {
    return { success: false, error: "No scheduled deletion found" };
  }

  const anonymizedEmail = `deleted-${cognitoId.slice(0, 8)}@havyn.ng`;
  const anonymizedName = "Deleted User";

  if (userType === "tenant") {
    await prisma.tenant.update({
      where: { cognitoId },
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

    await prisma.savedSearch.deleteMany({ where: { tenantCognitoId: cognitoId } });
    await prisma.notification.deleteMany({ where: { userCognitoId: cognitoId } });
  }

  if (userType === "manager") {
    await prisma.manager.update({
      where: { cognitoId },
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

    await prisma.notification.deleteMany({ where: { userCognitoId: cognitoId } });
  }

  if (userType === "landlord") {
    await prisma.landlord.update({
      where: { cognitoId },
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

    await prisma.notification.deleteMany({ where: { userCognitoId: cognitoId } });
  }

  await prisma.accountDeletion.update({
    where: { id: deletionRecord.id },
    data: { status: "Anonymized", anonymizedAt: new Date() },
  });

  return { success: true };
}

export async function getDeletionStatus(
  cognitoId: string
): Promise<{ status: string; scheduledFor?: Date } | null> {
  const deletion = await prisma.accountDeletion.findFirst({
    where: { cognitoId, status: "Scheduled" },
    orderBy: { createdAt: "desc" },
  });

  if (!deletion) return null;
  return { status: deletion.status, scheduledFor: deletion.scheduledFor };
}
