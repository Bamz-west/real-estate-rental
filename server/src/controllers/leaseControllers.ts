import { Request, Response } from "express";
import { prisma } from "../lib/prisma";

export const getLeases = async (req: Request, res: Response): Promise<void> => {
    try {
        const cognitoId = req.user?.id;
        const role = req.user?.role;

        const leases = await prisma.lease.findMany({
            where: role === "manager" ? {
                property: { managerCognitoId: cognitoId }
            } : undefined,
            include: {
                tenant: true,
                property: true
            },
            orderBy: { endDate: "desc" },
        });

        res.json(leases);
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving leases: ${error.message}` });
    }
};

export const getMyLeases = async (req: Request, res: Response): Promise<void> => {
    try {
        const cognitoId = req.user?.id;
        if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

        const leases = await prisma.lease.findMany({
            where: { tenantCognitoId: cognitoId },
            include: {
                property: {
                    select: { id: true, name: true, photoUrls: true, pricePerMonth: true, location: true }
                },
                payments: { orderBy: { dueDate: "desc" } },
            },
            orderBy: { endDate: "desc" },
        });

        res.json(leases);
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving leases: ${error.message}` });
    }
};

export const getPropertyLeases = async (req: Request, res: Response): Promise<void> => {
    try {
        const { propertyId } = req.params;

        const leases = await prisma.lease.findMany({
            where: { propertyId: Number(propertyId) },
            include: { tenant: true },
            orderBy: { endDate: "desc" },
        });

        res.json(leases);
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving property leases: ${error.message}` });
    }
};

export const acceptLease = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const cognitoId = req.user?.id;
        if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

        const lease = await prisma.lease.findUnique({ where: { id: Number(id) } });
        if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }
        if (lease.tenantCognitoId !== cognitoId) {
            res.status(403).json({ message: "Only the tenant on this lease can accept it" }); return;
        }
        if (lease.acceptedAt) {
            res.status(400).json({ message: "Lease has already been accepted" }); return;
        }

        const clientIp = req.headers["x-forwarded-for"] as string || req.socket.remoteAddress || "unknown";
        const tenant = await prisma.tenant.findUnique({ where: { cognitoId } });

        const updated = await prisma.lease.update({
            where: { id: Number(id) },
            data: {
                acceptedAt: new Date(),
                acceptedIp: clientIp,
                acceptedByName: tenant?.name || "Unknown",
                leaseStatus: "Signed",
            },
        });

        res.json(updated);
    } catch (error: any) {
        res.status(500).json({ message: `Error accepting lease: ${error.message}` });
    }
};

export const getLeasePayments = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;

        const payments = await prisma.payment.findMany({
            where: {
                leaseId: Number(id)
            }
        });

        res.json(payments);
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving lease payments: ${error.message}` });
    }
};