import { Request, Response } from "express";
import crypto from "crypto";
import { prisma } from "../lib/prisma";
import { verifyAuditChainIntegrity, safeRecordAudit } from "../lib/audit";

// All endpoints here are mounted under /admin and the parent admin router
// already enforces admin-only access. Inside each handler we further restrict
// based on AdminRole when the existing schema's role is not granular enough.
//
// IMPORTANT: every read of the audit log is itself audited (meta-log) so a
// rogue admin browsing the log leaves a trail.

const FINANCIAL_ACTION_PREFIXES = [
  "payment.",
  "payout.",
  "refund.",
  "escrow.",
  "movein.",
  "subaccount.",
  "split.",
  "ledger.",
];

function isFinancialAction(action: string): boolean {
  return FINANCIAL_ACTION_PREFIXES.some((p) => action.startsWith(p));
}

// GET /admin/audit-log
// Filters: entityType, entityId, action, actorId, from, to. Paginated.
export async function listAuditLog(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const admin = await prisma.admin.findUnique({ where: { cognitoId: callerId } });
    if (!admin || !admin.isActive) {
      res.status(403).json({ message: "Admin access required" });
      return;
    }

    const {
      entityType,
      entityId,
      action,
      actorId,
      from,
      to,
      cursor,
      limit: rawLimit,
    } = req.query;

    const limit = Math.min(parseInt((rawLimit as string) || "100", 10), 500);

    const where: Record<string, unknown> = {};
    if (entityType) where.entityType = entityType as string;
    if (entityId) where.entityId = entityId as string;
    if (action) where.action = { contains: action as string };
    if (actorId) where.actorId = actorId as string;
    if (from || to) {
      const eventTime: Record<string, Date> = {};
      if (from) eventTime.gte = new Date(from as string);
      if (to) eventTime.lte = new Date(to as string);
      where.eventTime = eventTime;
    }

    // FinanceAdmin sees only financial events. SupportAdmin sees only their
    // own actions. SuperAdmin/Admin see all (Admin scoped lower in v2).
    if (admin.role === "FinanceAdmin") {
      // Filter to financial action prefixes — combined with caller-supplied
      // action filter via AND.
      const orFilters = FINANCIAL_ACTION_PREFIXES.map((p) => ({ action: { startsWith: p } }));
      where.OR = orFilters;
    } else if (admin.role === "SupportAgent") {
      where.actorId = callerId;
    }

    const cursorId = cursor ? BigInt(cursor as string) : undefined;

    const rows = await prisma.auditLog.findMany({
      where: where as never,
      orderBy: { id: "desc" },
      take: limit + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? page[page.length - 1].id.toString() : null;

    // Meta-log: someone read the audit log
    await safeRecordAudit({
      action: "audit_log.read",
      entityType: "AuditLog",
      entityId: "list",
      metadata: { filters: { entityType, entityId, action, actorId, from, to }, count: page.length },
    });

    // BigInt isn't JSON-serializable — convert to string
    const serialized = page.map((r) => ({
      ...r,
      id: r.id.toString(),
    }));

    res.json({ rows: serialized, nextCursor });
  } catch (err) {
    console.error("[audit] listAuditLog error:", err);
    res.status(500).json({ message: "Failed to fetch audit log" });
  }
}

// GET /admin/audit-log/entity/:entityType/:entityId
// Returns the full history for a specific entity (e.g. all changes to Payment 42).
export async function getEntityAuditHistory(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const admin = await prisma.admin.findUnique({ where: { cognitoId: callerId } });
    if (!admin || !admin.isActive) {
      res.status(403).json({ message: "Admin access required" });
      return;
    }

    const { entityType, entityId } = req.params;

    if (admin.role === "FinanceAdmin" && !["Payment", "Payout", "Refund", "EscrowHold", "MoveInInvoice"].includes(entityType)) {
      res.status(403).json({ message: "FinanceAdmin can only view financial entities" });
      return;
    }

    const rows = await prisma.auditLog.findMany({
      where: { entityType, entityId },
      orderBy: { id: "asc" },
    });

    await safeRecordAudit({
      action: "audit_log.read",
      entityType: "AuditLog",
      entityId: `${entityType}:${entityId}`,
      metadata: { count: rows.length },
    });

    const serialized = rows.map((r) => ({ ...r, id: r.id.toString() }));
    res.json({ rows: serialized });
  } catch (err) {
    console.error("[audit] getEntityAuditHistory error:", err);
    res.status(500).json({ message: "Failed to fetch entity history" });
  }
}

// POST /admin/audit-log/verify
// Walk the chain and verify integrity. SuperAdmin only.
export async function verifyAuditIntegrity(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const admin = await prisma.admin.findUnique({ where: { cognitoId: callerId } });
    if (!admin || !admin.isActive || admin.role !== "SuperAdmin") {
      res.status(403).json({ message: "SuperAdmin only" });
      return;
    }

    const result = await verifyAuditChainIntegrity();

    await safeRecordAudit({
      action: "audit_log.integrity_check",
      entityType: "AuditLog",
      entityId: "chain",
      metadata: result as unknown as Record<string, unknown>,
    });

    res.json({
      ok: result.ok,
      rowsChecked: result.rowsChecked,
      firstBrokenId: result.firstBrokenId?.toString() ?? null,
      message: result.message,
    });
  } catch (err) {
    console.error("[audit] verifyAuditIntegrity error:", err);
    res.status(500).json({ message: "Integrity verification failed" });
  }
}

// GET /admin/audit-log/export?from=&to=&format=json
// Exports audit log as JSON or CSV with HMAC signature so external auditors
// can verify the export wasn't tampered with after retrieval.
export async function exportAuditLog(req: Request, res: Response): Promise<void> {
  try {
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const admin = await prisma.admin.findUnique({ where: { cognitoId: callerId } });
    if (!admin || !admin.isActive) {
      res.status(403).json({ message: "Admin access required" });
      return;
    }
    if (admin.role !== "SuperAdmin" && admin.role !== "FinanceAdmin") {
      res.status(403).json({ message: "SuperAdmin or FinanceAdmin only" });
      return;
    }

    const { from, to, format } = req.query;
    const where: Record<string, unknown> = {};
    if (from || to) {
      const eventTime: Record<string, Date> = {};
      if (from) eventTime.gte = new Date(from as string);
      if (to) eventTime.lte = new Date(to as string);
      where.eventTime = eventTime;
    }
    if (admin.role === "FinanceAdmin") {
      where.OR = FINANCIAL_ACTION_PREFIXES.map((p) => ({ action: { startsWith: p } }));
    }

    const rows = await prisma.auditLog.findMany({
      where: where as never,
      orderBy: { id: "asc" },
    });

    const serialized = rows.map((r) => ({ ...r, id: r.id.toString() }));
    const exportTimestamp = new Date().toISOString();

    const signingSecret = process.env.AUDIT_EXPORT_SIGNING_SECRET;
    if (!signingSecret) {
      res.status(500).json({ message: "Audit export signing secret not configured" });
      return;
    }

    const payload = {
      exportedAt: exportTimestamp,
      exportedBy: callerId,
      filter: { from: from ?? null, to: to ?? null },
      rowCount: serialized.length,
      rows: serialized,
    };
    const canonical = JSON.stringify(payload);
    const signature = crypto.createHmac("sha512", signingSecret).update(canonical).digest("hex");

    await safeRecordAudit({
      action: "audit_log.exported",
      entityType: "AuditLog",
      entityId: "export",
      metadata: {
        rowCount: serialized.length,
        from: from ?? null,
        to: to ?? null,
        signaturePrefix: signature.slice(0, 16),
      },
    });

    if (format === "csv") {
      const header = [
        "id",
        "eventTime",
        "actorType",
        "actorId",
        "actorIp",
        "action",
        "entityType",
        "entityId",
        "hash",
        "prevHash",
      ];
      const lines = [
        header.join(","),
        ...serialized.map((r) =>
          [
            r.id,
            r.eventTime.toISOString(),
            r.actorType,
            r.actorId ?? "",
            r.actorIp ?? "",
            r.action,
            r.entityType,
            r.entityId,
            r.hash,
            r.prevHash ?? "",
          ]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(",")
        ),
      ];
      res.setHeader("Content-Type", "text/csv");
      res.setHeader("Content-Disposition", `attachment; filename="audit-log-${exportTimestamp}.csv"`);
      res.setHeader("X-Audit-Export-Signature", signature);
      res.send(lines.join("\n"));
    } else {
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Disposition", `attachment; filename="audit-log-${exportTimestamp}.json"`);
      res.json({ ...payload, signature });
    }
  } catch (err) {
    console.error("[audit] exportAuditLog error:", err);
    res.status(500).json({ message: "Failed to export audit log" });
  }
}
