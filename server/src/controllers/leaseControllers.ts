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
import { emitToOps } from "../lib/socket";
import { monthlyRentForProperty } from "../lib/rentPeriod";
import { safeRecordAudit } from "../lib/audit";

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
                occupiedUnits: { select: { id: true, label: true }, orderBy: { label: "asc" } },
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
        // Havyn ops (admin) may view payments only for Havyn-managed leases.
        if (callerRole === "admin" && !isHavynAgent(lease.property.managerCognitoId)) {
            res.status(403).json({ message: "This lease is not managed by Havyn" });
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

// ─── LEASE TERMINATION ──────────────────────────────────────
const TERMINABLE_STATUSES = ["Active", "Signed", "TenantSigned"];
const CLAIM_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

// POST /leases/:id/terminate-request — tenant asks to end their lease early.
// Owner/ops then approves (full termination) or rejects.
export const requestLeaseTermination = async (req: Request, res: Response): Promise<void> => {
    try {
        const leaseId = Number(req.params.id);
        const tenantId = req.user?.id;
        const { reason, effectiveDate } = req.body as { reason?: string; effectiveDate?: string };

        const lease = await prisma.lease.findUnique({
            where: { id: leaseId },
            include: {
                property: { select: { name: true, managerCognitoId: true, landlordCognitoId: true, manager: { select: { email: true, name: true } } } },
                tenant: { select: { name: true } },
            },
        });
        if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }
        if (lease.tenantCognitoId !== tenantId) { res.status(403).json({ message: "Access Denied" }); return; }
        if (!TERMINABLE_STATUSES.includes(lease.leaseStatus)) {
            res.status(400).json({ message: "Only an active lease can be terminated" }); return;
        }
        if (lease.terminationStatus === "Requested") {
            res.status(400).json({ message: "A termination request is already pending" }); return;
        }

        await prisma.lease.update({
            where: { id: leaseId },
            data: {
                terminationStatus: "Requested",
                terminationReason: reason || null,
                terminationRequestedAt: new Date(),
                terminationEffectiveDate: effectiveDate ? new Date(effectiveDate) : null,
                terminationNote: null,
            },
        });

        // Notify the property owner (manager / self-managing landlord), and the
        // ops console for Havyn-managed properties.
        const ownerCognitoId = lease.property.managerCognitoId;
        await tripleNotify({
            userCognitoId: ownerCognitoId,
            userType: "manager",
            type: "SystemAlert",
            title: "Lease termination requested",
            message: `${lease.tenant?.name || "A tenant"} requested to end their lease for "${lease.property.name}".`,
            metadata: { leaseId, propertyName: lease.property.name },
            socketEvent: "lease_termination_requested",
            socketData: { leaseId, propertyName: lease.property.name },
        });
        if (isHavynAgent(lease.property.managerCognitoId)) {
            emitToOps("lease_termination_requested", { leaseId, propertyName: lease.property.name });
        }

        res.json({ message: "Termination requested" });
    } catch (error: any) {
        res.status(500).json({ message: `Error requesting termination: ${error.message}` });
    }
};

// PUT /leases/:id/terminate-review — owner/ops approves or rejects a request.
// Approve = full termination: lease Terminated, all occupied units freed, and
// any held deposit moved into the 7-day claim window (existing escrow flow).
export const reviewLeaseTermination = async (req: Request, res: Response): Promise<void> => {
    try {
        const leaseId = Number(req.params.id);
        const callerId = req.user?.id;
        const callerRole = req.user?.role;
        const { action, note } = req.body as { action: "approve" | "reject"; note?: string };

        const lease = await prisma.lease.findUnique({
            where: { id: leaseId },
            include: { property: { select: { name: true, managerCognitoId: true, landlordCognitoId: true } } },
        });
        if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }

        const isMgr = lease.property.managerCognitoId === callerId;
        const isOwner = lease.property.landlordCognitoId === callerId;
        if (callerRole !== "admin" && !isMgr && !isOwner) {
            res.status(403).json({ message: "Access Denied" }); return;
        }
        // Admin (Havyn ops) acts as the managing agent — only on Havyn-managed
        // leases, never on independent managers'/landlords' leases.
        if (callerRole === "admin" && !isHavynAgent(lease.property.managerCognitoId)) {
            res.status(403).json({ message: "This lease is not managed by Havyn" }); return;
        }
        if (lease.terminationStatus !== "Requested") {
            res.status(400).json({ message: "No pending termination request for this lease" }); return;
        }

        if (action === "reject") {
            await prisma.lease.update({
                where: { id: leaseId },
                data: { terminationStatus: "Rejected", terminationNote: note || null },
            });
            await tripleNotify({
                userCognitoId: lease.tenantCognitoId,
                userType: "tenant",
                type: "SystemAlert",
                title: "Termination request declined",
                message: `Your request to end the lease for "${lease.property.name}" was declined.${note ? ` Note: ${note}` : ""}`,
                metadata: { leaseId, propertyName: lease.property.name },
                socketEvent: "lease_termination_reviewed",
                socketData: { leaseId, status: "Rejected" },
            });
            await safeRecordAudit({
                action: "lease.termination_rejected",
                entityType: "Lease",
                entityId: leaseId,
                after: { terminationStatus: "Rejected", note: note || null },
                metadata: { propertyId: lease.propertyId, tenantCognitoId: lease.tenantCognitoId },
            });
            res.json({ message: "Termination rejected" });
            return;
        }

        // Approve = full termination.
        await prisma.$transaction(async (tx) => {
            await tx.lease.update({
                where: { id: leaseId },
                data: {
                    leaseStatus: "Terminated",
                    terminationStatus: "Approved",
                    terminatedAt: new Date(),
                    terminationEffectiveDate: lease.terminationEffectiveDate ?? new Date(),
                    terminationNote: note || null,
                },
            });
            // Free every unit this lease occupied.
            await tx.unit.updateMany({
                where: { currentLeaseId: leaseId },
                data: { status: "Available", currentLeaseId: null },
            });
            // Move any still-held deposit into the 7-day claim window so the
            // existing escrow lifecycle (claim / release) takes over.
            await tx.escrowHold.updateMany({
                where: { leaseId, status: "Held" },
                data: { status: "PendingRelease", claimWindowEndsAt: new Date(Date.now() + CLAIM_WINDOW_MS) },
            });
        });

        await tripleNotify({
            userCognitoId: lease.tenantCognitoId,
            userType: "tenant",
            type: "SystemAlert",
            title: "Lease terminated",
            message: `Your lease for "${lease.property.name}" has been terminated. Any held deposit enters the standard release window.`,
            metadata: { leaseId, propertyName: lease.property.name },
            socketEvent: "lease_termination_reviewed",
            socketData: { leaseId, status: "Approved" },
        });
        if (isHavynAgent(lease.property.managerCognitoId)) {
            emitToOps("lease_termination_reviewed", { leaseId, status: "Approved" });
        }

        await safeRecordAudit({
            action: "lease.terminated",
            entityType: "Lease",
            entityId: leaseId,
            before: { leaseStatus: lease.leaseStatus, terminationStatus: "Requested" },
            after: { leaseStatus: "Terminated", terminationStatus: "Approved", note: note || null },
            metadata: { propertyId: lease.propertyId, tenantCognitoId: lease.tenantCognitoId },
        });

        res.json({ message: "Lease terminated" });
    } catch (error: any) {
        res.status(500).json({ message: `Error reviewing termination: ${error.message}` });
    }
};

// POST /leases/:id/release-unit — owner/ops releases ONE unit of a multi-unit
// lease (partial cancellation amendment): frees the unit, decrements the unit
// count, recomputes go-forward rent, and scales unpaid scheduled payments. The
// lease continues for the remaining units. Use full termination for the last unit.
export const releaseLeaseUnit = async (req: Request, res: Response): Promise<void> => {
    try {
        const leaseId = Number(req.params.id);
        const callerId = req.user?.id;
        const callerRole = req.user?.role;
        const { unitId } = req.body as { unitId: number };

        const lease = await prisma.lease.findUnique({
            where: { id: leaseId },
            include: { property: true },
        });
        if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }

        const isMgr = lease.property.managerCognitoId === callerId;
        const isOwner = lease.property.landlordCognitoId === callerId;
        if (callerRole !== "admin" && !isMgr && !isOwner) {
            res.status(403).json({ message: "Access Denied" }); return;
        }
        // Admin (Havyn ops) acts as the managing agent — only on Havyn-managed leases.
        if (callerRole === "admin" && !isHavynAgent(lease.property.managerCognitoId)) {
            res.status(403).json({ message: "This lease is not managed by Havyn" }); return;
        }
        if (lease.unitsLeased <= 1) {
            res.status(400).json({ message: "Use full termination for a single-unit lease" }); return;
        }

        const unit = await prisma.unit.findUnique({ where: { id: Number(unitId) } });
        if (!unit || unit.currentLeaseId !== leaseId) {
            res.status(400).json({ message: "That unit is not occupied by this lease" }); return;
        }

        const oldUnits = lease.unitsLeased;
        const newUnits = oldUnits - 1;
        const newRent = monthlyRentForProperty(lease.property, newUnits);

        let releasedDeposit = 0;
        await prisma.$transaction(async (tx) => {
            await tx.unit.update({
                where: { id: unit.id },
                data: { status: "Available", currentLeaseId: null },
            });

            // Prorate the security deposit. One unit's share is split off into a
            // PendingRelease hold so the standard 7-day claim/release window (and
            // any landlord deposit claim) governs the refund; the remainder stays
            // held for the units the tenant keeps.
            const heldDeposit = await tx.escrowHold.findFirst({
                where: { leaseId, type: "SecurityDeposit", status: "Held" },
            });
            let newDeposit: number;
            if (heldDeposit && heldDeposit.amount > 0) {
                releasedDeposit = Math.round(heldDeposit.amount / oldUnits);
                await tx.escrowHold.update({
                    where: { id: heldDeposit.id },
                    data: { amount: heldDeposit.amount - releasedDeposit },
                });
                await tx.escrowHold.create({
                    data: {
                        leaseId,
                        tenantCognitoId: lease.tenantCognitoId,
                        amount: releasedDeposit,
                        type: "SecurityDeposit",
                        status: "PendingRelease",
                        claimWindowEndsAt: new Date(Date.now() + CLAIM_WINDOW_MS),
                    },
                });
                newDeposit = Math.max(0, lease.deposit - releasedDeposit);
            } else {
                // No escrow on file — keep the lease's recorded deposit proportional.
                newDeposit = Math.round((lease.deposit * newUnits) / oldUnits);
            }

            await tx.lease.update({
                where: { id: leaseId },
                data: { unitsLeased: newUnits, rent: newRent, deposit: newDeposit },
            });
            // Scale unpaid scheduled payments to the reduced unit count.
            const pending = await tx.payment.findMany({
                where: { leaseId, paymentStatus: { in: ["Pending", "Overdue"] } },
                select: { id: true, amountDue: true },
            });
            for (const p of pending) {
                await tx.payment.update({
                    where: { id: p.id },
                    data: { amountDue: Math.round((p.amountDue * newUnits) / oldUnits) },
                });
            }
        });

        const depositNote =
            releasedDeposit > 0
                ? ` ₦${releasedDeposit.toLocaleString()} of your deposit enters the release window.`
                : "";
        await tripleNotify({
            userCognitoId: lease.tenantCognitoId,
            userType: "tenant",
            type: "SystemAlert",
            title: "Unit released",
            message: `One unit of your lease for "${lease.property.name}" was released. Your lease now covers ${newUnits} unit(s) at ₦${newRent.toLocaleString()}/mo.${depositNote}`,
            metadata: { leaseId, unitId: unit.id, unitsLeased: newUnits, releasedDeposit },
            socketEvent: "lease_unit_released",
            socketData: { leaseId, unitsLeased: newUnits },
        });

        await safeRecordAudit({
            action: "lease.unit_released",
            entityType: "Lease",
            entityId: leaseId,
            before: { unitsLeased: oldUnits, rent: lease.rent, deposit: lease.deposit },
            after: { unitsLeased: newUnits, rent: newRent, releasedUnitId: unit.id, releasedDeposit },
            metadata: { propertyId: lease.propertyId, tenantCognitoId: lease.tenantCognitoId },
        });

        res.json({ message: "Unit released", unitsLeased: newUnits, rent: newRent, releasedDeposit });
    } catch (error: any) {
        res.status(500).json({ message: `Error releasing unit: ${error.message}` });
    }
};
