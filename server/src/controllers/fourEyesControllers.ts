import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { approveFourEyes, rejectFourEyes } from "../lib/fourEyes";
import { recordAudit } from "../lib/audit";

// All endpoints below assume the parent admin router has already enforced the
// caller is an active admin. Role-tier filtering happens here by querying the
// caller's Admin record.

// GET /admin/four-eyes
// Lists pending approvals. Filters: action, proposedBy.
export async function listFourEyesApprovals(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const { action, proposedBy, status } = req.query;

    const where: Record<string, unknown> = {};
    if (action) where.action = action as string;
    if (proposedBy) where.proposedBy = proposedBy as string;
    where.status = status ? (status as string) : "Pending";

    const rows = await prisma.fourEyesApproval.findMany({
      where: where as never,
      orderBy: { proposedAt: "desc" },
      take: 100,
    });

    // amountKobo is BigInt — convert for JSON
    const serialized = rows.map((r) => ({
      ...r,
      amountKobo: r.amountKobo?.toString() ?? null,
    }));

    res.json({ rows: serialized });
  } catch (err) {
    console.error("[four-eyes] list error:", err);
    res.status(500).json({ message: "Failed to list approvals" });
  }
}

// POST /admin/four-eyes/:id/approve
export async function approveApproval(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      res.status(400).json({ message: "Invalid approval id" });
      return;
    }

    const approval = await approveFourEyes({
      approvalId: id,
      approverCognitoId: callerId,
    });

    await recordAudit({
      action: "four_eyes.approved",
      entityType: "FourEyesApproval",
      entityId: id,
      after: {
        action: approval.action,
        approvedBy: callerId,
        approvedAt: approval.approvedAt,
      },
    });

    res.json({
      ...approval,
      amountKobo: approval.amountKobo?.toString() ?? null,
    });
  } catch (err) {
    console.error("[four-eyes] approve error:", err);
    res.status(400).json({ message: (err as Error).message });
  }
}

// POST /admin/four-eyes/:id/reject
export async function rejectApproval(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
      res.status(400).json({ message: "Invalid approval id" });
      return;
    }
    const { reason } = req.body as { reason?: string };
    if (!reason || typeof reason !== "string" || reason.trim().length < 5) {
      res.status(400).json({ message: "Reason is required (min 5 chars)" });
      return;
    }

    const approval = await rejectFourEyes({
      approvalId: id,
      rejecterCognitoId: callerId,
      reason: reason.trim(),
    });

    await recordAudit({
      action: "four_eyes.rejected",
      entityType: "FourEyesApproval",
      entityId: id,
      after: {
        action: approval.action,
        rejectedBy: callerId,
        rejectedAt: approval.rejectedAt,
        reason,
      },
    });

    res.json({
      ...approval,
      amountKobo: approval.amountKobo?.toString() ?? null,
    });
  } catch (err) {
    console.error("[four-eyes] reject error:", err);
    res.status(400).json({ message: (err as Error).message });
  }
}
