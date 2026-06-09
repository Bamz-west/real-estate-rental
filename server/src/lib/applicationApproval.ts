import { prisma } from "./prisma";
import { tripleNotify } from "./notifications";
import { sendApplicationStatusUpdate } from "./email";
import { isHavynAgent } from "./havynAgent";

// Auto-approval guardrails — conservative on purpose. A clear-cut application
// skips the ops queue; anything below the bar waits for a human.
export const AUTO_APPROVE_MIN_RENTSCORE = 80;
export const AUTO_APPROVE_MAX_RENT_BURDEN = 0.4;

/**
 * Core application approval: transactional unit re-check, approve, auto-reject
 * conflicting applications when the last unit is taken, then notify everyone.
 * Throws if there aren't enough units (caller surfaces a 409). Shared by the
 * manual approve endpoint and the auto-approve path so the logic can't diverge.
 */
export async function approveApplicationCore(
  applicationId: number,
  unitNumberOverride?: string | null
): Promise<void> {
  const application = await prisma.application.findUnique({
    where: { id: applicationId },
    include: { property: true, tenant: true },
  });
  if (!application) throw new Error("Application not found");

  const unitsNeeded = application.unitsRequested || 1;
  const propertyId = application.propertyId;
  const totalUnits = application.property.totalUnits;
  let autoRejectedIds: number[] = [];

  await prisma.$transaction(async (tx) => {
    const [leaseAgg, approvedAppAgg] = await Promise.all([
      tx.lease.aggregate({
        where: {
          propertyId,
          endDate: { gte: new Date() },
          leaseStatus: { in: ["Pending", "TenantSigned", "Signed", "Active"] },
        },
        _sum: { unitsLeased: true },
      }),
      tx.application.aggregate({
        where: { propertyId, status: "Approved", leaseId: null, id: { not: applicationId } },
        _sum: { unitsRequested: true },
      }),
    ]);
    const occupiedUnits =
      (leaseAgg._sum.unitsLeased || 0) + (approvedAppAgg._sum.unitsRequested || 0);
    const availableUnits = totalUnits - occupiedUnits;

    if (unitsNeeded > availableUnits) {
      throw new Error(
        `Only ${availableUnits} unit(s) available. This application requires ${unitsNeeded}.`
      );
    }

    let unitNumber: string | null = null;
    if (totalUnits > 1) {
      const startUnit = occupiedUnits + 1;
      const unitNumbers = Array.from({ length: unitsNeeded }, (_, i) => `Unit ${startUnit + i}`);
      unitNumber = unitNumberOverride || unitNumbers.join(",");
    }

    await tx.application.update({
      where: { id: applicationId },
      data: { status: "Approved", unitNumber },
    });

    const remaining = availableUnits - unitsNeeded;
    if (remaining <= 0) {
      const conflicting = await tx.application.findMany({
        where: { propertyId, status: "Pending", id: { not: applicationId } },
        select: { id: true },
      });
      if (conflicting.length > 0) {
        await tx.application.updateMany({
          where: { id: { in: conflicting.map((c) => c.id) } },
          data: {
            status: "Denied",
            rejectionReason:
              "This property is no longer available — another applicant was approved.",
          },
        });
        autoRejectedIds = conflicting.map((c) => c.id);
      }
    }
  });

  // Notify auto-rejected tenants
  if (autoRejectedIds.length > 0) {
    const rejectedApps = await prisma.application.findMany({
      where: { id: { in: autoRejectedIds } },
      include: { property: true, tenant: true },
    });
    for (const ra of rejectedApps) {
      await tripleNotify({
        userCognitoId: ra.tenantCognitoId,
        userType: "tenant",
        type: "ApplicationUpdate",
        title: "Application Denied",
        message: `Your application for "${ra.property.name}" was not approved — the property is no longer available.`,
        metadata: { applicationId: ra.id, propertyName: ra.property.name, status: "Denied" },
        socketEvent: "application_status",
        socketData: { applicationId: ra.id, propertyName: ra.property.name, status: "Denied" },
        emailFn: () =>
          sendApplicationStatusUpdate({
            tenantEmail: ra.tenant.email,
            tenantName: ra.tenant.name,
            propertyName: ra.property.name,
            status: "Denied",
          }),
      });
    }
  }

  // Notify the approved tenant
  await tripleNotify({
    userCognitoId: application.tenantCognitoId,
    userType: "tenant",
    type: "ApplicationUpdate",
    title: "Application Approved",
    message: `Your application for "${application.property.name}" has been approved.`,
    metadata: { applicationId: application.id, propertyName: application.property.name, status: "Approved" },
    socketEvent: "application_status",
    socketData: { applicationId: application.id, propertyName: application.property.name, status: "Approved" },
    emailFn: () =>
      sendApplicationStatusUpdate({
        tenantEmail: application.tenant.email,
        tenantName: application.tenant.name,
        propertyName: application.property.name,
        status: "Approved",
      }),
  });
}

/**
 * Auto-approve a freshly-submitted application when it's clearly qualified,
 * removing it from the ops queue. Conservative: only Havyn-managed properties,
 * KYC-verified tenant, strong rentScore, and an affordable rent burden. Any
 * miss (or a units conflict) leaves the application Pending for ops review.
 * Returns true if it auto-approved.
 */
export async function autoApproveIfEligible(applicationId: number): Promise<boolean> {
  const app = await prisma.application.findUnique({
    where: { id: applicationId },
    include: {
      property: { select: { managerCognitoId: true, pricePerMonth: true } },
      tenant: { select: { isVerified: true, rentScore: true } },
    },
  });
  if (!app || app.status !== "Pending") return false;

  // Only Havyn-managed properties are eligible for auto-approval.
  if (!isHavynAgent(app.property.managerCognitoId)) return false;

  // Tenant must be KYC-verified with a strong rent score.
  if (!app.tenant.isVerified) return false;
  if ((app.tenant.rentScore ?? 0) < AUTO_APPROVE_MIN_RENTSCORE) return false;

  // Affordability: total monthly commitment must stay within the burden cap.
  const activeLeases = await prisma.lease.findMany({
    where: {
      tenantCognitoId: app.tenantCognitoId,
      endDate: { gte: new Date() },
      leaseStatus: { in: ["Pending", "TenantSigned", "Signed", "Active"] },
    },
    select: { rent: true },
  });
  const existingMonthly = activeLeases.reduce((s, l) => s + (l.rent || 0), 0);
  const thisRent = app.property.pricePerMonth * (app.unitsRequested || 1);
  const incomeLow = app.monthlyIncome ? parseInt(app.monthlyIncome.split("-")[0], 10) || 0 : 0;
  if (incomeLow <= 0) return false; // no income signal — needs a human
  if ((existingMonthly + thisRent) / incomeLow > AUTO_APPROVE_MAX_RENT_BURDEN) return false;

  try {
    await approveApplicationCore(applicationId);
    return true;
  } catch {
    // e.g. a units conflict — leave Pending for ops.
    return false;
  }
}
