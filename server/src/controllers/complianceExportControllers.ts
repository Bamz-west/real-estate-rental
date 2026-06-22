import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { toCsv, sendCsv, dateStamp, CsvCell } from "../lib/csvExport";
import { safeRecordAudit } from "../lib/audit";

// ─── COMPLIANCE: DOWNLOADABLE FINANCIAL TRAILS ───────────────
// Full-window CSV exports of every money-movement table for accounting and
// regulatory reconciliation. Distinct from the paginated admin dashboards:
// these stream the entire filtered set, are tamper-evident (X-Export-Signature
// when EXPORT_SIGNING_SECRET is set), and every export is itself audited.
//
// Mounted under /admin (admin auth + active session enforced by the parent
// router). Tier gating (FinanceAdmin/SuperAdmin) is applied at the route.

function parseWindow(req: Request): { gte?: Date; lte?: Date; hasFilter: boolean } {
  const { startDate, endDate } = req.query;
  const out: { gte?: Date; lte?: Date; hasFilter: boolean } = { hasFilter: false };
  if (typeof startDate === "string" && startDate) {
    const d = new Date(startDate);
    if (!isNaN(d.getTime())) { out.gte = d; out.hasFilter = true; }
  }
  if (typeof endDate === "string" && endDate) {
    const d = new Date(endDate);
    if (!isNaN(d.getTime())) { out.lte = d; out.hasFilter = true; }
  }
  return out;
}

async function logExport(action: string, rowCount: number, req: Request): Promise<void> {
  await safeRecordAudit({
    action,
    entityType: "Export",
    entityId: action,
    metadata: { rowCount, by: req.user?.id, range: { from: req.query.startDate ?? null, to: req.query.endDate ?? null } },
  });
}

// GET /admin/financial/payouts/export
export async function exportPayoutsCsv(req: Request, res: Response): Promise<void> {
  try {
    const w = parseWindow(req);
    const rows = await prisma.payout.findMany({
      where: w.hasFilter ? { createdAt: { ...(w.gte && { gte: w.gte }), ...(w.lte && { lte: w.lte }) } } : {},
      orderBy: { createdAt: "asc" },
    });
    const header = [
      "id", "createdAt", "status", "recipientType", "recipientCognitoId", "feeType",
      "amountNaira", "paymentId", "bookingId", "moveInInvoiceId", "paystackTransferRef",
      "retryCount", "failureReason", "holdUntil", "lastAttemptAt",
    ];
    const data: CsvCell[][] = rows.map((r) => [
      r.id, r.createdAt, r.status, r.recipientType, r.recipientCognitoId, r.feeType,
      r.amount, r.paymentId, r.bookingId, r.moveInInvoiceId, r.paystackTransferRef,
      r.retryCount, r.failureReason, r.holdUntil, r.lastAttemptAt,
    ]);
    await logExport("payout.exported", rows.length, req);
    sendCsv(res, `havyn-payouts-${dateStamp()}.csv`, toCsv(header, data));
  } catch (err) {
    console.error("[compliance] exportPayoutsCsv error:", err);
    res.status(500).json({ message: "Failed to export payouts" });
  }
}

// GET /admin/financial/refunds/export
export async function exportRefundsCsv(req: Request, res: Response): Promise<void> {
  try {
    const w = parseWindow(req);
    const rows = await prisma.refund.findMany({
      where: w.hasFilter ? { createdAt: { ...(w.gte && { gte: w.gte }), ...(w.lte && { lte: w.lte }) } } : {},
      orderBy: { createdAt: "asc" },
    });
    const header = [
      "id", "createdAt", "status", "tenantCognitoId", "amountNaira", "reason",
      "leaseId", "bookingId", "paymentId", "paystackRefundRef", "approvedBy",
      "processedAt", "notes",
    ];
    const data: CsvCell[][] = rows.map((r) => [
      r.id, r.createdAt, r.status, r.tenantCognitoId, r.amount, r.reason,
      r.leaseId, r.bookingId, r.paymentId, r.paystackRefundRef, r.approvedBy,
      r.processedAt, r.notes,
    ]);
    await logExport("refund.exported", rows.length, req);
    sendCsv(res, `havyn-refunds-${dateStamp()}.csv`, toCsv(header, data));
  } catch (err) {
    console.error("[compliance] exportRefundsCsv error:", err);
    res.status(500).json({ message: "Failed to export refunds" });
  }
}

// GET /admin/financial/escrow/export
export async function exportEscrowCsv(req: Request, res: Response): Promise<void> {
  try {
    const w = parseWindow(req);
    const rows = await prisma.escrowHold.findMany({
      where: w.hasFilter ? { createdAt: { ...(w.gte && { gte: w.gte }), ...(w.lte && { lte: w.lte }) } } : {},
      include: {
        lease: { include: { property: { select: { name: true } }, tenant: { select: { name: true, email: true } } } },
      },
      orderBy: { createdAt: "asc" },
    });
    const header = [
      "id", "createdAt", "status", "type", "tenantCognitoId", "tenantName", "tenantEmail",
      "property", "amountNaira", "releasedAmountNaira", "deductionAmountNaira", "deductionReason",
      "leaseId", "bookingId", "releasedAt", "claimWindowEndsAt", "counterDisputeWindowEndsAt",
    ];
    const data: CsvCell[][] = rows.map((e) => [
      e.id, e.createdAt, e.status, e.type, e.tenantCognitoId,
      e.lease?.tenant?.name, e.lease?.tenant?.email, e.lease?.property?.name,
      e.amount, e.releasedAmount, e.deductionAmount, e.deductionReason,
      e.leaseId, e.bookingId, e.releasedAt, e.claimWindowEndsAt, e.counterDisputeWindowEndsAt,
    ]);
    await logExport("escrow.exported", rows.length, req);
    sendCsv(res, `havyn-escrow-${dateStamp()}.csv`, toCsv(header, data));
  } catch (err) {
    console.error("[compliance] exportEscrowCsv error:", err);
    res.status(500).json({ message: "Failed to export escrow holds" });
  }
}

// GET /admin/financial/deposit-claims/export
export async function exportDepositClaimsCsv(req: Request, res: Response): Promise<void> {
  try {
    const w = parseWindow(req);
    const rows = await prisma.depositClaim.findMany({
      where: w.hasFilter ? { createdAt: { ...(w.gte && { gte: w.gte }), ...(w.lte && { lte: w.lte }) } } : {},
      orderBy: { createdAt: "asc" },
    });
    const header = [
      "id", "createdAt", "status", "escrowHoldId", "claimantCognitoId", "claimantRole",
      "claimAmountNaira", "reason", "adjudicatorAdminId", "adjudicationReason",
      "adjudicatedSplit", "adjudicatedAt", "tenantDisputeReason", "tenantDisputedAt",
    ];
    const data: CsvCell[][] = rows.map((c) => [
      c.id, c.createdAt, c.status, c.escrowHoldId, c.claimantCognitoId, c.claimantRole,
      c.claimAmount, c.reason, c.adjudicatorAdminId, c.adjudicationReason,
      c.adjudicatedSplit ? JSON.stringify(c.adjudicatedSplit) : "", c.adjudicatedAt,
      c.tenantDisputeReason, c.tenantDisputedAt,
    ]);
    await logExport("deposit_claim.exported", rows.length, req);
    sendCsv(res, `havyn-deposit-claims-${dateStamp()}.csv`, toCsv(header, data));
  } catch (err) {
    console.error("[compliance] exportDepositClaimsCsv error:", err);
    res.status(500).json({ message: "Failed to export deposit claims" });
  }
}

// GET /admin/financial/payments/export
// Every rent Payment row in the window (not just Paid) for full reconciliation.
export async function exportPaymentsCsv(req: Request, res: Response): Promise<void> {
  try {
    const w = parseWindow(req);
    const rows = await prisma.payment.findMany({
      where: w.hasFilter ? { dueDate: { ...(w.gte && { gte: w.gte }), ...(w.lte && { lte: w.lte }) } } : {},
      include: {
        lease: { include: { property: { select: { name: true } }, tenant: { select: { name: true, email: true } } } },
      },
      orderBy: { dueDate: "asc" },
    });
    const header = [
      "id", "status", "dueDate", "paymentDate", "amountDueNaira", "amountPaidNaira",
      "paymentMethod", "reference", "leaseId", "property", "tenantName", "tenantEmail",
    ];
    const data: CsvCell[][] = rows.map((p) => [
      p.id, p.paymentStatus, p.dueDate, p.paymentDate, p.amountDue, p.amountPaid,
      p.paymentMethod, p.reference, p.leaseId, p.lease?.property?.name,
      p.lease?.tenant?.name, p.lease?.tenant?.email,
    ]);
    await logExport("payment.exported", rows.length, req);
    sendCsv(res, `havyn-payments-${dateStamp()}.csv`, toCsv(header, data));
  } catch (err) {
    console.error("[compliance] exportPaymentsCsv error:", err);
    res.status(500).json({ message: "Failed to export payments" });
  }
}
