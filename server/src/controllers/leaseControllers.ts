import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { tripleNotify } from "../lib/notifications";
import {
    sendLeaseTenantSignedNotification,
    sendLeaseActivatedNotification,
    sendLeaseActivatedManagerConfirmation,
} from "../lib/email";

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

        const lease = await prisma.lease.findUnique({
            where: { id: Number(id) },
            include: { property: { include: { manager: true } }, tenant: true },
        });
        if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }
        if (lease.tenantCognitoId !== cognitoId) {
            res.status(403).json({ message: "Only the tenant on this lease can accept it" }); return;
        }
        if (lease.acceptedAt) {
            res.status(400).json({ message: "Lease has already been accepted" }); return;
        }

        const clientIp = req.headers["x-forwarded-for"] as string || req.socket.remoteAddress || "unknown";

        // Require signature on file before signing
        const tenant = await prisma.tenant.findUnique({ where: { cognitoId }, select: { signatureUrl: true } });
        if (!tenant?.signatureUrl) {
            res.status(400).json({ message: "Please upload your signature before signing the lease" });
            return;
        }

        const updated = await prisma.lease.update({
            where: { id: Number(id) },
            data: {
                acceptedAt: new Date(),
                acceptedIp: clientIp,
                acceptedByName: lease.tenant.name || "Unknown",
                leaseStatus: "TenantSigned",
                tenantSignatureUrl: tenant.signatureUrl,
            },
        });

        // Triple-notify tenant: you signed, awaiting manager co-sign
        await tripleNotify({
            userCognitoId: lease.tenantCognitoId,
            userType: "tenant",
            type: "LeaseTenantSigned",
            title: "Lease Signed",
            message: `You have signed the lease for "${lease.property.name}". Waiting for manager co-signature.`,
            metadata: { leaseId: lease.id, propertyName: lease.property.name },
            socketEvent: "lease_tenant_signed",
            socketData: { leaseId: lease.id, propertyName: lease.property.name },
        });

        // Triple-notify manager: tenant signed, please co-sign
        if (lease.property.manager) {
            await tripleNotify({
                userCognitoId: lease.property.managerCognitoId,
                userType: "manager",
                type: "LeaseTenantSigned",
                title: "Tenant Signed Lease",
                message: `${lease.tenant.name} has signed the lease for "${lease.property.name}". Please review and co-sign.`,
                metadata: { leaseId: lease.id, propertyName: lease.property.name, tenantName: lease.tenant.name },
                socketEvent: "lease_tenant_signed",
                socketData: { leaseId: lease.id, propertyName: lease.property.name, tenantName: lease.tenant.name },
                emailFn: () =>
                    sendLeaseTenantSignedNotification({
                        managerEmail: lease.property.manager!.email,
                        managerName: lease.property.manager!.name,
                        tenantName: lease.tenant.name,
                        propertyName: lease.property.name,
                    }),
            });
        }

        res.json(updated);
    } catch (error: any) {
        res.status(500).json({ message: `Error accepting lease: ${error.message}` });
    }
};

export const counterSignLease = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const cognitoId = req.user?.id;
        if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

        const lease = await prisma.lease.findUnique({
            where: { id: Number(id) },
            include: { property: { include: { manager: true } }, tenant: true },
        });

        if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }
        if (lease.property.managerCognitoId !== cognitoId) {
            res.status(403).json({ message: "Only the property manager can co-sign this lease" }); return;
        }
        if (lease.leaseStatus !== "TenantSigned") {
            res.status(400).json({ message: "Lease must be signed by the tenant first" }); return;
        }

        const clientIp = req.headers["x-forwarded-for"] as string || req.socket.remoteAddress || "unknown";
        const manager = await prisma.manager.findUnique({ where: { cognitoId } });

        if (!manager?.signatureUrl) {
            res.status(400).json({ message: "Please upload your signature before co-signing the lease" });
            return;
        }

        const updated = await prisma.lease.update({
            where: { id: Number(id) },
            data: {
                managerSignedAt: new Date(),
                managerSignedIp: clientIp,
                managerSignedByName: manager.name || "Unknown",
                leaseStatus: "Active",
                managerSignatureUrl: manager.signatureUrl,
            },
        });

        // Triple-notify tenant: lease is now active
        await tripleNotify({
            userCognitoId: lease.tenantCognitoId,
            userType: "tenant",
            type: "LeaseActivated",
            title: "Lease Activated",
            message: `Your lease for "${lease.property.name}" is now active! The manager has co-signed.`,
            metadata: { leaseId: lease.id, propertyName: lease.property.name },
            socketEvent: "lease_activated",
            socketData: { leaseId: lease.id, propertyName: lease.property.name },
            emailFn: () =>
                sendLeaseActivatedNotification({
                    tenantEmail: lease.tenant.email,
                    tenantName: lease.tenant.name,
                    propertyName: lease.property.name,
                }),
        });

        // Triple-notify manager: lease activated confirmation
        await tripleNotify({
            userCognitoId: cognitoId,
            userType: "manager",
            type: "LeaseActivated",
            title: "Lease Activated",
            message: `Lease for "${lease.property.name}" with ${lease.tenant.name} is now active.`,
            metadata: { leaseId: lease.id, propertyName: lease.property.name, tenantName: lease.tenant.name },
            socketEvent: "lease_activated",
            socketData: { leaseId: lease.id, propertyName: lease.property.name, tenantName: lease.tenant.name },
            emailFn: () =>
                sendLeaseActivatedManagerConfirmation({
                    managerEmail: lease.property.manager!.email,
                    managerName: lease.property.manager!.name,
                    tenantName: lease.tenant.name,
                    propertyName: lease.property.name,
                }),
        });

        res.json(updated);
    } catch (error: any) {
        res.status(500).json({ message: `Error co-signing lease: ${error.message}` });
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
