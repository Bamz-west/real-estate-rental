import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { tripleNotify } from "../lib/notifications";

export const requestRenewal = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const cognitoId = req.user?.id;

    const lease = await prisma.lease.findUnique({ where: { id: Number(id) } });
    if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }
    if (lease.tenantCognitoId !== cognitoId) { res.status(403).json({ message: "Not your lease" }); return; }
    if (lease.renewalStatus === "Requested") { res.status(400).json({ message: "Renewal already requested" }); return; }

    const updated = await prisma.lease.update({
      where: { id: Number(id) },
      data: { renewalStatus: "Requested", renewalNote: req.body.note || null },
      include: { property: true },
    });

    // Triple-notify manager: renewal requested
    await tripleNotify({
      userCognitoId: updated.property.managerCognitoId,
      userType: "manager",
      type: "RenewalRequested",
      title: "Lease Renewal Requested",
      message: `A tenant has requested renewal for "${updated.property.name}".`,
      metadata: { leaseId: updated.id, propertyName: updated.property.name },
      socketEvent: "renewal_requested",
      socketData: { leaseId: updated.id, propertyName: updated.property.name },
    });

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const processRenewal = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { action, newRent, durationMonths } = req.body; // action: "approve" | "reject"

    const lease = await prisma.lease.findUnique({
      where: { id: Number(id) },
      include: { property: true },
    });

    if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }
    if (lease.property.managerCognitoId !== req.user?.id) { res.status(403).json({ message: "Not your property" }); return; }
    if (lease.renewalStatus !== "Requested") { res.status(400).json({ message: "No pending renewal request" }); return; }

    if (action === "reject") {
      await prisma.lease.update({
        where: { id: Number(id) },
        data: { renewalStatus: "Rejected" },
      });

      // Triple-notify tenant: renewal rejected
      await tripleNotify({
        userCognitoId: lease.tenantCognitoId,
        userType: "tenant",
        type: "RenewalProcessed",
        title: "Renewal Rejected",
        message: `Your lease renewal request for "${lease.property.name}" has been rejected.`,
        metadata: { leaseId: lease.id, propertyName: lease.property.name, action: "rejected" },
        socketEvent: "renewal_processed",
        socketData: { leaseId: lease.id, propertyName: lease.property.name, action: "rejected" },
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
        },
      }),
    ]);

    // Triple-notify tenant: renewal approved
    await tripleNotify({
      userCognitoId: lease.tenantCognitoId,
      userType: "tenant",
      type: "RenewalProcessed",
      title: "Renewal Approved",
      message: `Your lease renewal for "${lease.property.name}" has been approved.`,
      metadata: { leaseId: lease.id, newLeaseId: newLease.id, propertyName: lease.property.name, action: "approved" },
      socketEvent: "renewal_processed",
      socketData: { leaseId: lease.id, newLeaseId: newLease.id, propertyName: lease.property.name, action: "approved" },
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
        property: { managerCognitoId: cognitoId },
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
