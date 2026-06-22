import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { tripleNotify } from "../lib/notifications";
import {
    sendLeaseTenantSignedNotification,
    sendLeaseActivatedNotification,
    sendLeaseActivatedManagerConfirmation,
} from "../lib/email";
import { isHavynAgent } from "../lib/havynAgent";
import { autoCountersignHavynLease } from "../lib/havynLeaseSigning";

export const getLeases = async (req: Request, res: Response): Promise<void> => {
    try {
        const cognitoId = req.user?.id;
        const role = req.user?.role;
        if (!cognitoId || !role) {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }

        // Scope by role. Admin sees everything; managers/landlords see only
        // their properties; tenants see only their own leases.
        let where: any;
        if (role === "admin") {
            where = undefined;
        } else if (role === "manager") {
            where = { property: { managerCognitoId: cognitoId } };
        } else if (role === "landlord") {
            where = { property: { landlordCognitoId: cognitoId } };
        } else if (role === "tenant") {
            where = { tenantCognitoId: cognitoId };
        } else {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        const leases = await prisma.lease.findMany({
            where,
            include: {
                tenant: { select: { cognitoId: true, name: true, email: true, phoneNumber: true } },
                property: { include: { location: true } },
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
        const callerId = req.user?.id;
        const callerRole = req.user?.role;
        if (!callerId || !callerRole) {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }

        const property = await prisma.property.findUnique({
            where: { id: Number(propertyId) },
            select: { managerCognitoId: true, landlordCognitoId: true },
        });
        if (!property) {
            res.status(404).json({ message: "Property not found" });
            return;
        }

        const isMgr = property.managerCognitoId === callerId;
        const isOwner = property.landlordCognitoId === callerId;
        if (callerRole !== "admin" && !isMgr && !isOwner) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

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

// Payments across every lease of a property. The property tenants view needs
// this to show each lease's current-month payment status. Returns an empty
// array (never 404) when the property simply has no leases/payments yet, so the
// UI can render a clean empty state instead of surfacing a "server error".
export const getPropertyPayments = async (req: Request, res: Response): Promise<void> => {
    try {
        const { propertyId } = req.params;
        const callerId = req.user?.id;
        const callerRole = req.user?.role;
        if (!callerId || !callerRole) {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }

        const property = await prisma.property.findUnique({
            where: { id: Number(propertyId) },
            select: { managerCognitoId: true, landlordCognitoId: true },
        });
        if (!property) {
            res.status(404).json({ message: "Property not found" });
            return;
        }

        const isMgr = property.managerCognitoId === callerId;
        const isOwner = property.landlordCognitoId === callerId;
        if (callerRole !== "admin" && !isMgr && !isOwner) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        const payments = await prisma.payment.findMany({
            where: { lease: { propertyId: Number(propertyId) } },
            orderBy: { dueDate: "desc" },
        });

        res.json(payments);
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving property payments: ${error.message}` });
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

        // Havyn-managed: auto-countersign immediately on Havyn's behalf — the
        // lease activates the moment the tenant signs (no human bottleneck).
        if (isHavynAgent(lease.property.managerCognitoId)) {
            await autoCountersignHavynLease(lease.id).catch((err) =>
                console.error("[LEASE] Havyn auto-countersign error:", err.message)
            );
            res.json(updated);
            return;
        }

        // Triple-notify the property signer (manager record, or self-managing landlord)
        let recipientCognitoId: string | null = null;
        let recipientType: "manager" | "landlord" | null = null;
        let recipientName: string | null = null;
        let recipientEmail: string | null = null;
        if (lease.property.manager) {
            recipientCognitoId = lease.property.managerCognitoId;
            recipientType = "manager";
            recipientName = lease.property.manager.name;
            recipientEmail = lease.property.manager.email;
        } else if (lease.property.landlordCognitoId) {
            const landlord = await prisma.landlord.findUnique({
                where: { cognitoId: lease.property.landlordCognitoId },
                select: { cognitoId: true, name: true, email: true },
            });
            if (landlord) {
                recipientCognitoId = landlord.cognitoId;
                recipientType = "landlord";
                recipientName = landlord.name;
                recipientEmail = landlord.email;
            }
        }
        if (recipientCognitoId && recipientType) {
            await tripleNotify({
                userCognitoId: recipientCognitoId,
                userType: recipientType,
                type: "LeaseTenantSigned",
                title: "Tenant Signed Lease",
                message: `${lease.tenant.name} has signed the lease for "${lease.property.name}". Please review and co-sign.`,
                metadata: { leaseId: lease.id, propertyName: lease.property.name, tenantName: lease.tenant.name },
                socketEvent: "lease_tenant_signed",
                socketData: { leaseId: lease.id, propertyName: lease.property.name, tenantName: lease.tenant.name },
                emailFn: recipientEmail
                    ? () =>
                          sendLeaseTenantSignedNotification({
                              managerEmail: recipientEmail!,
                              managerName: recipientName || "",
                              tenantName: lease.tenant.name,
                              propertyName: lease.property.name,
                          })
                    : undefined,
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

        // Allow either the manager OR the self-managing landlord to countersign
        const isManager = lease.property.managerCognitoId === cognitoId;
        const isSelfManagingLandlord =
            lease.property.landlordCognitoId === cognitoId &&
            lease.property.landlordCognitoId === lease.property.managerCognitoId;
        if (!isManager && !isSelfManagingLandlord) {
            res.status(403).json({ message: "Only the property manager or self-managing landlord can co-sign this lease" }); return;
        }
        if (lease.leaseStatus !== "TenantSigned") {
            res.status(400).json({ message: "Lease must be signed by the tenant first" }); return;
        }

        const clientIp = req.headers["x-forwarded-for"] as string || req.socket.remoteAddress || "unknown";

        let signerName: string | null = null;
        let signerEmail: string | null = null;
        let signerSignatureUrl: string | null = null;
        let signerType: "manager" | "landlord" = "manager";
        if (isManager) {
            const manager = await prisma.manager.findUnique({ where: { cognitoId } });
            signerName = manager?.name || null;
            signerEmail = manager?.email || null;
            signerSignatureUrl = manager?.signatureUrl || null;
            signerType = "manager";
        } else {
            const landlord = await prisma.landlord.findUnique({ where: { cognitoId } });
            signerName = landlord?.name || null;
            signerEmail = landlord?.email || null;
            signerSignatureUrl = landlord?.signatureUrl || null;
            signerType = "landlord";
        }

        if (!signerSignatureUrl) {
            res.status(400).json({ message: "Please upload your signature before co-signing the lease" });
            return;
        }

        const updated = await prisma.lease.update({
            where: { id: Number(id) },
            data: {
                managerSignedAt: new Date(),
                managerSignedIp: clientIp,
                managerSignedByName: signerName || "Unknown",
                leaseStatus: "Active",
                managerSignatureUrl: signerSignatureUrl,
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

        // Triple-notify the signer (manager or self-managing landlord): lease activated confirmation
        await tripleNotify({
            userCognitoId: cognitoId,
            userType: signerType,
            type: "LeaseActivated",
            title: "Lease Activated",
            message: `Lease for "${lease.property.name}" with ${lease.tenant.name} is now active.`,
            metadata: { leaseId: lease.id, propertyName: lease.property.name, tenantName: lease.tenant.name },
            socketEvent: "lease_activated",
            socketData: { leaseId: lease.id, propertyName: lease.property.name, tenantName: lease.tenant.name },
            emailFn: signerEmail
                ? () =>
                      sendLeaseActivatedManagerConfirmation({
                          managerEmail: signerEmail!,
                          managerName: signerName || "",
                          tenantName: lease.tenant.name,
                          propertyName: lease.property.name,
                      })
                : undefined,
        });

        res.json(updated);
    } catch (error: any) {
        res.status(500).json({ message: `Error co-signing lease: ${error.message}` });
    }
};

export const getLeasePayments = async (req: Request, res: Response): Promise<void> => {
    try {
        const { id } = req.params;
        const callerId = req.user?.id;
        const callerRole = req.user?.role;
        if (!callerId || !callerRole) {
            res.status(401).json({ message: "Unauthorized" });
            return;
        }

        const lease = await prisma.lease.findUnique({
            where: { id: Number(id) },
            select: {
                tenantCognitoId: true,
                property: { select: { managerCognitoId: true, landlordCognitoId: true } },
            },
        });
        if (!lease) {
            res.status(404).json({ message: "Lease not found" });
            return;
        }

        const isTenant = lease.tenantCognitoId === callerId;
        const isMgr = lease.property.managerCognitoId === callerId;
        const isOwner = lease.property.landlordCognitoId === callerId;
        if (callerRole !== "admin" && !isTenant && !isMgr && !isOwner) {
            res.status(403).json({ message: "Access Denied" });
            return;
        }

        const payments = await prisma.payment.findMany({
            where: { leaseId: Number(id) },
        });

        res.json(payments);
    } catch (error: any) {
        res.status(500).json({ message: `Error retrieving lease payments: ${error.message}` });
    }
};
