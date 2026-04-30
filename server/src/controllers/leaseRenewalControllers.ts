import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { tripleNotify } from "../lib/notifications";
import {
  sendLeaseRenewalRequestNotification,
  sendLeaseRenewalDecisionNotification,
} from "../lib/email";
import { getLawyerStampUrl } from "../lib/platformSettings";

/**
 * Resolve the property manager or self-managing landlord for notifications.
 */
async function resolvePropertyOwner(property: { managerCognitoId: string; landlordCognitoId: string | null }) {
  // Try manager first
  const manager = await prisma.manager.findUnique({
    where: { cognitoId: property.managerCognitoId },
    select: { cognitoId: true, name: true, email: true },
  });
  if (manager) {
    return { id: manager.cognitoId, type: "manager" as const, name: manager.name, email: manager.email };
  }

  // Fall back to landlord (self-managing)
  if (property.landlordCognitoId) {
    const landlord = await prisma.landlord.findUnique({
      where: { cognitoId: property.landlordCognitoId },
      select: { cognitoId: true, name: true, email: true },
    });
    if (landlord) {
      return { id: landlord.cognitoId, type: "landlord" as const, name: landlord.name, email: landlord.email };
    }
  }

  return null;
}

export const requestRenewal = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const cognitoId = req.user?.id;

    const lease = await prisma.lease.findUnique({
      where: { id: Number(id) },
      include: { property: true, tenant: true },
    });
    if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }
    if (lease.tenantCognitoId !== cognitoId) { res.status(403).json({ message: "Not your lease" }); return; }
    if (lease.renewalStatus === "Requested") { res.status(400).json({ message: "Renewal already requested" }); return; }

    const updated = await prisma.lease.update({
      where: { id: Number(id) },
      data: { renewalStatus: "Requested", renewalNote: req.body.note || null },
      include: { property: true },
    });

    // Resolve the correct recipient (manager or self-managing landlord)
    const owner = await resolvePropertyOwner(updated.property);

    if (owner) {
      await tripleNotify({
        userCognitoId: owner.id,
        userType: owner.type,
        type: "RenewalRequested",
        title: "Lease Renewal Requested",
        message: `${lease.tenant.name} has requested to renew their lease for "${updated.property.name}".`,
        metadata: { leaseId: updated.id, propertyName: updated.property.name, tenantName: lease.tenant.name },
        socketEvent: "renewal_requested",
        socketData: { leaseId: updated.id, propertyName: updated.property.name, tenantName: lease.tenant.name },
        emailFn: () =>
          sendLeaseRenewalRequestNotification({
            managerEmail: owner.email,
            managerName: owner.name,
            tenantName: lease.tenant.name,
            propertyName: updated.property.name,
          }),
      });
    }

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const processRenewal = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { action, newRent, durationMonths } = req.body; // action: "approve" | "reject"
    const cognitoId = req.user?.id;

    const lease = await prisma.lease.findUnique({
      where: { id: Number(id) },
      include: { property: true, tenant: true },
    });

    if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }

    // Allow manager OR self-managing landlord
    const isManager = lease.property.managerCognitoId === cognitoId;
    const isLandlord = lease.property.landlordCognitoId === cognitoId;
    if (!isManager && !isLandlord) { res.status(403).json({ message: "Not your property" }); return; }
    if (lease.renewalStatus !== "Requested") { res.status(400).json({ message: "No pending renewal request" }); return; }

    if (action === "reject") {
      await prisma.lease.update({
        where: { id: Number(id) },
        data: { renewalStatus: "Rejected" },
      });

      await tripleNotify({
        userCognitoId: lease.tenantCognitoId,
        userType: "tenant",
        type: "RenewalProcessed",
        title: "Renewal Rejected",
        message: `Your lease renewal request for "${lease.property.name}" has been rejected.`,
        metadata: { leaseId: lease.id, propertyName: lease.property.name, action: "rejected" },
        socketEvent: "renewal_processed",
        socketData: { leaseId: lease.id, propertyName: lease.property.name, action: "rejected" },
        emailFn: () =>
          sendLeaseRenewalDecisionNotification({
            tenantEmail: lease.tenant.email,
            tenantName: lease.tenant.name,
            propertyName: lease.property.name,
            approved: false,
          }),
      });

      res.json({ message: "Renewal rejected" });
      return;
    }

    // Approve: create a new lease starting after the current one ends
    const months = durationMonths || 12;
    const newStartDate = new Date(lease.endDate);
    const newEndDate = new Date(newStartDate);
    newEndDate.setMonth(newEndDate.getMonth() + months);
    const rent = newRent || lease.rent;

    // Snapshot the platform's current lawyer stamp onto the renewed lease.
    const stampSnapshotUrl = await getLawyerStampUrl();

    const [_, newLease] = await prisma.$transaction([
      prisma.lease.update({
        where: { id: Number(id) },
        data: { renewalStatus: "Approved", renewalRent: rent },
      }),
      prisma.lease.create({
        data: {
          startDate: newStartDate,
          endDate: newEndDate,
          rent,
          deposit: lease.deposit,
          propertyId: lease.propertyId,
          tenantCognitoId: lease.tenantCognitoId,
          lawyerStampUrl: stampSnapshotUrl,
        },
      }),
    ]);

    await tripleNotify({
      userCognitoId: lease.tenantCognitoId,
      userType: "tenant",
      type: "RenewalProcessed",
      title: "Renewal Approved",
      message: `Your lease renewal for "${lease.property.name}" has been approved.`,
      metadata: { leaseId: lease.id, newLeaseId: newLease.id, propertyName: lease.property.name, action: "approved" },
      socketEvent: "renewal_processed",
      socketData: { leaseId: lease.id, newLeaseId: newLease.id, propertyName: lease.property.name, action: "approved" },
      emailFn: () =>
        sendLeaseRenewalDecisionNotification({
          tenantEmail: lease.tenant.email,
          tenantName: lease.tenant.name,
          propertyName: lease.property.name,
          approved: true,
        }),
    });

    res.json({ message: "Renewal approved", newLease });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getRenewalRequests = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;

    const leases = await prisma.lease.findMany({
      where: {
        OR: [
          { property: { managerCognitoId: cognitoId } },
          { property: { landlordCognitoId: cognitoId } },
        ],
        renewalStatus: "Requested",
      },
      include: {
        property: { select: { id: true, name: true } },
        tenant: { select: { name: true, email: true, phoneNumber: true } },
      },
      orderBy: { endDate: "asc" },
    });

    res.json(leases);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};
