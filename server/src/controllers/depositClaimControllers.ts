import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { recordAudit, safeRecordAudit } from "../lib/audit";
import { requiresFourEyes, proposeFourEyes } from "../lib/fourEyes";
import { tripleNotify } from "../lib/notifications";

// ─── DEPOSIT CLAIM CONTROLLERS ──────────────────────────────
// Per FINANCIAL_AND_ADMIN_BUILD_PLAN.md §3:
//   * Manager/landlord files a claim during 7-day window after lease end.
//   * Admin reviews evidence + adjudicates a split (landlord vs tenant).
//   * 4-eyes is required when total disputed amount ≥ ₦1M.
//   * Tenant has 7 days to counter-dispute the adjudication.

// POST /claims/file
// Body: { escrowHoldId, claimAmount, reason, evidenceUrls[] }
// Caller: manager or landlord (auth role gate is at the route level).
export async function fileClaim(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    const callerRole = (req.user?.role || "").toLowerCase();
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    if (callerRole !== "manager" && callerRole !== "landlord") {
      res.status(403).json({ message: "Only managers/landlords may file claims" });
      return;
    }

    const { escrowHoldId, claimAmount, reason, evidenceUrls } = req.body as {
      escrowHoldId?: number;
      claimAmount?: number;
      reason?: string;
      evidenceUrls?: string[];
    };

    if (!escrowHoldId || !claimAmount || claimAmount <= 0 || !reason || reason.trim().length < 20) {
      res.status(400).json({
        message: "escrowHoldId, claimAmount > 0, and a reason of ≥20 chars are required",
      });
      return;
    }

    const hold = await prisma.escrowHold.findUnique({
      where: { id: escrowHoldId },
      include: { lease: { include: { property: true } } },
    });
    if (!hold) {
      res.status(404).json({ message: "EscrowHold not found" });
      return;
    }
    if (hold.status !== "PendingRelease") {
      res.status(409).json({
        message: `Cannot claim: hold is in status "${hold.status}". Claims are only accepted when status=PendingRelease.`,
      });
      return;
    }
    if (hold.claimWindowEndsAt && hold.claimWindowEndsAt < new Date()) {
      res.status(409).json({ message: "Claim window has expired" });
      return;
    }
    if (claimAmount > hold.amount) {
      res.status(400).json({
        message: `Claim amount (₦${claimAmount}) exceeds caution deposit (₦${hold.amount})`,
      });
      return;
    }

    // Authorization: claimant must be the manager or landlord of the lease's property.
    const property = hold.lease?.property;
    const isManager = callerRole === "manager" && property?.managerCognitoId === callerId;
    const isLandlord = callerRole === "landlord" && property?.landlordCognitoId === callerId;
    if (!isManager && !isLandlord) {
      res.status(403).json({
        message: "Only the property's manager or landlord may file a claim against this deposit",
      });
      return;
    }

    const claim = await prisma.depositClaim.create({
      data: {
        escrowHoldId,
        claimantCognitoId: callerId,
        claimantRole: callerRole,
        claimAmount,
        reason: reason.trim(),
        evidenceUrls: evidenceUrls ?? [],
      },
    });

    await recordAudit({
      action: "deposit_claim.filed",
      entityType: "DepositClaim",
      entityId: claim.id,
      after: { escrowHoldId, claimantCognitoId: callerId, claimAmount, reason: reason.trim() },
    });

    // Notify tenant the claim was filed.
    await tripleNotify({
      userCognitoId: hold.tenantCognitoId,
      userType: "tenant",
      type: "SystemAlert",
      title: "Deposit claim filed",
      message: `A claim of ₦${claimAmount.toLocaleString()} has been filed against your caution deposit. An admin will review it.`,
      metadata: { claimId: claim.id, escrowHoldId },
      socketEvent: "deposit_claim_filed",
      socketData: { claimId: claim.id, escrowHoldId, claimAmount },
    }).catch(() => undefined);

    res.status(201).json({ claim });
  } catch (err) {
    console.error("[deposit-claim] file error:", err);
    res.status(500).json({ message: "Failed to file claim" });
  }
}

// GET /admin/deposit-claims  (admin)
// Filters: status, escrowHoldId
export async function listClaimsAdmin(req: Request, res: Response): Promise<void> {
  try {
    const { status, escrowHoldId } = req.query;
    const where: Record<string, unknown> = {};
    if (status) where.status = status as string;
    if (escrowHoldId) where.escrowHoldId = parseInt(escrowHoldId as string, 10);

    const claims = await prisma.depositClaim.findMany({
      where: where as never,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { escrowHold: true },
    });
    res.json({ claims });
  } catch (err) {
    console.error("[deposit-claim] list error:", err);
    res.status(500).json({ message: "Failed to list claims" });
  }
}

// POST /admin/deposit-claims/:id/adjudicate  (admin, fresh MFA)
// Body: { landlordAmount, tenantAmount, reason }
export async function adjudicateClaim(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      res.status(400).json({ message: "Invalid claim id" });
      return;
    }
    const { landlordAmount, tenantAmount, reason } = req.body as {
      landlordAmount?: number;
      tenantAmount?: number;
      reason?: string;
    };
    if (
      landlordAmount === undefined ||
      tenantAmount === undefined ||
      landlordAmount < 0 ||
      tenantAmount < 0 ||
      !reason ||
      reason.trim().length < 20
    ) {
      res.status(400).json({
        message: "landlordAmount + tenantAmount (both ≥0) + reason ≥20 chars are required",
      });
      return;
    }

    const claim = await prisma.depositClaim.findUnique({
      where: { id },
      include: { escrowHold: true },
    });
    if (!claim) {
      res.status(404).json({ message: "Claim not found" });
      return;
    }
    if (claim.status !== "Pending") {
      res.status(409).json({ message: `Claim is in status "${claim.status}"` });
      return;
    }
    const total = landlordAmount + tenantAmount;
    if (Math.round(total * 100) / 100 !== Math.round(claim.escrowHold.amount * 100) / 100) {
      res.status(400).json({
        message: `Split must total ₦${claim.escrowHold.amount}. Got ₦${total}.`,
      });
      return;
    }

    // 4-eyes: claims ≥ ₦1M require a second admin approval.
    const amountKobo = BigInt(Math.round(claim.escrowHold.amount * 100));
    if (requiresFourEyes({ action: "escrow.release", amountKobo })) {
      const approval = await proposeFourEyes({
        action: "escrow.release",
        payload: { claimId: id, landlordAmount, tenantAmount, reason: reason.trim() },
        amountKobo,
        proposedBy: callerId,
        proposalReason: `Adjudicate deposit claim #${id}: landlord ₦${landlordAmount}, tenant ₦${tenantAmount}`,
      });
      res.status(202).json({
        code: "four_eyes_required",
        approvalId: approval.id,
        message: "Approval queued. A second admin must approve before the split executes.",
      });
      return;
    }

    const adminRow = await prisma.admin.findUnique({ where: { cognitoId: callerId } });
    const sevenDaysFromNow = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      prisma.depositClaim.update({
        where: { id },
        data: {
          status: "Adjudicated",
          adjudicatorAdminId: adminRow?.id ?? null,
          adjudicationReason: reason.trim(),
          adjudicatedSplit: { landlord: landlordAmount, tenant: tenantAmount },
          adjudicatedAt: new Date(),
        },
      }),
      prisma.escrowHold.update({
        where: { id: claim.escrowHoldId },
        data: {
          status: "Adjudicated",
          counterDisputeWindowEndsAt: sevenDaysFromNow,
        },
      }),
    ]);

    await recordAudit({
      action: "deposit_claim.adjudicated",
      entityType: "DepositClaim",
      entityId: id,
      after: {
        landlordAmount,
        tenantAmount,
        adminId: adminRow?.id,
        reason: reason.trim(),
      },
      metadata: { escrowHoldId: claim.escrowHoldId },
    });

    // Notify both parties so the 7-day counter-dispute window is on the clock.
    const property = await prisma.lease.findUnique({
      where: { id: claim.escrowHold.leaseId ?? -1 },
      include: { property: { select: { name: true } } },
    });
    const propertyName = property?.property?.name ?? "the property";
    await tripleNotify({
      userCognitoId: claim.escrowHold.tenantCognitoId,
      userType: "tenant",
      type: "SystemAlert",
      title: "Deposit claim decision",
      message: `Admin has decided the deposit split for ${propertyName}: you receive ₦${tenantAmount.toLocaleString()}. You have 7 days to dispute if you disagree.`,
      metadata: { claimId: id, tenantAmount, landlordAmount },
      socketEvent: "deposit_claim_adjudicated",
      socketData: { claimId: id, tenantAmount, landlordAmount },
    }).catch(() => undefined);

    res.json({
      ok: true,
      adjudicatedSplit: { landlord: landlordAmount, tenant: tenantAmount },
      counterDisputeWindowEndsAt: sevenDaysFromNow,
    });
  } catch (err) {
    console.error("[deposit-claim] adjudicate error:", err);
    res.status(500).json({ message: "Failed to adjudicate" });
  }
}

// POST /claims/:id/dispute  (tenant)
// Body: { reason }
// Tenant counter-disputes an adjudicated split during the 7-day window.
export async function disputeClaim(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      res.status(400).json({ message: "Invalid claim id" });
      return;
    }
    const { reason } = req.body as { reason?: string };
    if (!reason || reason.trim().length < 20) {
      res.status(400).json({ message: "Reason ≥20 chars is required" });
      return;
    }

    const claim = await prisma.depositClaim.findUnique({
      where: { id },
      include: { escrowHold: true },
    });
    if (!claim) {
      res.status(404).json({ message: "Claim not found" });
      return;
    }
    if (claim.escrowHold.tenantCognitoId !== callerId) {
      res.status(403).json({ message: "Only the deposit holder may dispute" });
      return;
    }
    if (claim.status !== "Adjudicated") {
      res.status(409).json({ message: `Claim is in status "${claim.status}"` });
      return;
    }
    if (
      claim.escrowHold.counterDisputeWindowEndsAt &&
      claim.escrowHold.counterDisputeWindowEndsAt < new Date()
    ) {
      res.status(409).json({ message: "Counter-dispute window has expired" });
      return;
    }

    await prisma.$transaction([
      prisma.depositClaim.update({
        where: { id },
        data: {
          status: "TenantDisputed",
          tenantDisputeReason: reason.trim(),
          tenantDisputedAt: new Date(),
        },
      }),
      prisma.escrowHold.update({
        where: { id: claim.escrowHoldId },
        data: { status: "Disputed" },
      }),
    ]);

    await safeRecordAudit({
      action: "deposit_claim.tenant_disputed",
      entityType: "DepositClaim",
      entityId: id,
      after: { reason: reason.trim() },
    });

    res.json({ ok: true });
  } catch (err) {
    console.error("[deposit-claim] dispute error:", err);
    res.status(500).json({ message: "Failed to dispute" });
  }
}
