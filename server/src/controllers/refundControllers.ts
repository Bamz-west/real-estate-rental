import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { RefundReason, CancellationPolicy } from "@prisma/client";
import { tripleNotify } from "../lib/notifications";
import { initiateRefund } from "../lib/paystack";
import { recordRefundAdjustment } from "../lib/revenueLedger";
import { recordAudit } from "../lib/audit";
import { requiresFourEyes, proposeFourEyes } from "../lib/fourEyes";
import { checkAdminRefundBurst } from "../lib/adminAnomaly";

// ─── Cancellation refund percentage ──────────────────────────
// Exported for unit testing — pure policy logic.
export function getRefundPercentage(
  policy: CancellationPolicy,
  daysUntilCheckIn: number
): number {
  switch (policy) {
    case "Flexible":
      return daysUntilCheckIn >= 1 ? 100 : 0;
    case "Moderate":
      return daysUntilCheckIn >= 5 ? 100 : 50;
    case "Strict":
      return daysUntilCheckIn >= 14 ? 100 : daysUntilCheckIn >= 5 ? 50 : 0;
    case "NonRefundable":
      return 0;
    default:
      return 0;
  }
}

// ─── Request Refund (Tenant) ─────────────────────────────────
export const requestRefund = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const tenantCognitoId = req.user!.id;
    const { leaseId, bookingId, paymentId, reason, notes } = req.body;

    if (!leaseId && !bookingId && !paymentId) {
      res.status(400).json({
        message: "Must provide leaseId, bookingId, or paymentId",
      });
      return;
    }

    let amount = 0;
    let refundReason: RefundReason = reason || "DepositReturn";

    if (bookingId) {
      // Booking cancellation refund
      const booking = await prisma.booking.findUnique({
        where: { id: Number(bookingId) },
        include: { property: true },
      });

      if (!booking || booking.tenantCognitoId !== tenantCognitoId) {
        res.status(404).json({ message: "Booking not found" });
        return;
      }

      refundReason = "Cancellation";
      const policy = booking.property.cancellationPolicy || "NonRefundable";
      const daysUntil = Math.ceil(
        (booking.checkIn.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
      );
      const pct = getRefundPercentage(policy, daysUntil);
      const accommodationCost =
        booking.nightlyRate * booking.nights * booking.unitsBooked;
      amount = (accommodationCost * pct) / 100 + booking.cautionDeposit;
    } else if (leaseId) {
      // Deposit return refund
      const lease = await prisma.lease.findUnique({
        where: { id: Number(leaseId) },
      });

      if (!lease || lease.tenantCognitoId !== tenantCognitoId) {
        res.status(404).json({ message: "Lease not found" });
        return;
      }

      refundReason = "DepositReturn";
      amount = lease.deposit;
    } else if (paymentId) {
      // Overpayment refund
      const payment = await prisma.payment.findUnique({
        where: { id: Number(paymentId) },
        include: { lease: true },
      });

      if (!payment || payment.lease.tenantCognitoId !== tenantCognitoId) {
        res.status(404).json({ message: "Payment not found" });
        return;
      }

      refundReason = "Overpayment";
      amount = payment.amountPaid - payment.amountDue;
      if (amount <= 0) {
        res.status(400).json({ message: "No overpayment to refund" });
        return;
      }
    }

    // Check for existing pending refund
    const existing = await prisma.refund.findFirst({
      where: {
        tenantCognitoId,
        status: { in: ["Pending", "Approved", "Processing"] },
        ...(bookingId && { bookingId: Number(bookingId) }),
        ...(leaseId && { leaseId: Number(leaseId) }),
        ...(paymentId && { paymentId: Number(paymentId) }),
      },
    });

    if (existing) {
      res.status(409).json({ message: "A refund request already exists" });
      return;
    }

    const refund = await prisma.refund.create({
      data: {
        tenantCognitoId,
        amount,
        reason: refundReason,
        notes: notes || null,
        ...(leaseId && { leaseId: Number(leaseId) }),
        ...(bookingId && { bookingId: Number(bookingId) }),
        ...(paymentId && { paymentId: Number(paymentId) }),
      },
    });

    res.status(201).json(refund);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error requesting refund: ${error.message}` });
  }
};

// ─── Get My Refunds (Tenant) ────────────────────────────────
export const getMyRefunds = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const tenantCognitoId = req.user!.id;

    const refunds = await prisma.refund.findMany({
      where: { tenantCognitoId },
      include: {
        lease: { include: { property: { select: { name: true } } } },
        booking: { include: { property: { select: { name: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(refunds);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching refunds: ${error.message}` });
  }
};

// ─── Get All Refunds (Admin) ────────────────────────────────
export const getAllRefunds = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { status } = req.query;

    const refunds = await prisma.refund.findMany({
      where: status ? { status: status as any } : undefined,
      include: {
        lease: { include: { property: { select: { name: true } } } },
        booking: { include: { property: { select: { name: true } } } },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(refunds);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching refunds: ${error.message}` });
  }
};

// ─── Review Refund (Admin) ──────────────────────────────────
export const reviewRefund = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const { action, notes, adjustedAmount } = req.body;
    const adminCognitoId = req.user!.id;

    const refund = await prisma.refund.findUnique({
      where: { id: Number(id) },
    });

    if (!refund) {
      res.status(404).json({ message: "Refund not found" });
      return;
    }

    if (refund.status !== "Pending") {
      res.status(400).json({
        message: `Cannot review a refund with status "${refund.status}"`,
      });
      return;
    }

    if (action === "approve") {
      await prisma.refund.update({
        where: { id: Number(id) },
        data: {
          status: "Approved",
          approvedBy: adminCognitoId,
          notes: notes || null,
          amount: adjustedAmount ? Number(adjustedAmount) : refund.amount,
        },
      });
    } else if (action === "reject") {
      await prisma.refund.update({
        where: { id: Number(id) },
        data: {
          status: "Rejected",
          approvedBy: adminCognitoId,
          notes: notes || null,
        },
      });
    } else {
      res.status(400).json({ message: "Action must be 'approve' or 'reject'" });
      return;
    }

    const updated = await prisma.refund.findUnique({
      where: { id: Number(id) },
      include: {
        lease: { include: { property: { select: { name: true } } } },
        booking: { include: { property: { select: { name: true } } } },
      },
    });

    // Triple-notify tenant: refund reviewed
    const statusText = action === "approve" ? "approved" : "rejected";
    const propertyName = updated?.lease?.property?.name || updated?.booking?.property?.name || "your property";
    await tripleNotify({
      userCognitoId: refund.tenantCognitoId,
      userType: "tenant",
      type: "RefundProcessed",
      title: `Refund ${statusText.charAt(0).toUpperCase() + statusText.slice(1)}`,
      message: `Your refund request for "${propertyName}" has been ${statusText}.`,
      metadata: { refundId: refund.id, propertyName, action: statusText },
      socketEvent: "refund_reviewed",
      socketData: { refundId: refund.id, propertyName, action: statusText },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error reviewing refund: ${error.message}` });
  }
};

// ─── Process Refund (Admin — mark as completed) ─────────────
export const processRefund = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const callerId = req.user?.id;
    if (!callerId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const refund = await prisma.refund.findUnique({
      where: { id: Number(id) },
      include: { payment: { include: { lease: { select: { propertyId: true } } } } },
    });

    if (!refund) {
      res.status(404).json({ message: "Refund not found" });
      return;
    }
    if (refund.status !== "Approved") {
      res.status(400).json({ message: "Refund must be approved first" });
      return;
    }

    // 4-eyes for refunds ≥ ₦1M. The actual Paystack call only fires after a
    // second admin approves; until then the refund stays Approved and a
    // FourEyesApproval is queued.
    const amountKobo = BigInt(Math.round(refund.amount * 100));
    if (requiresFourEyes({ action: "refund.process", amountKobo })) {
      const approval = await proposeFourEyes({
        action: "refund.process",
        payload: { refundId: refund.id },
        amountKobo,
        proposedBy: callerId,
        proposalReason: `Process refund #${refund.id} for ₦${refund.amount.toLocaleString()}`,
      });
      res.status(202).json({
        code: "four_eyes_required",
        approvalId: approval.id,
        message: "Approval queued. A second admin must approve before the refund executes.",
      });
      return;
    }

    // Find the original Paystack transaction reference. We refund against the
    // Payment that this refund came from; Booking refunds use bookingId →
    // booking.paystackReference (handled separately for now).
    let paystackTxnRef: string | undefined;
    if (refund.paymentId) {
      const pmt = await prisma.payment.findUnique({
        where: { id: refund.paymentId },
        select: { reference: true },
      });
      paystackTxnRef = pmt?.reference ?? undefined;
    }

    let paystackRefundRef: string | null = null;
    if (paystackTxnRef) {
      const result = await initiateRefund({
        transaction: paystackTxnRef,
        amount: Math.round(refund.amount * 100), // kobo
      });
      paystackRefundRef = result?.data?.id ? String(result.data.id) : null;
    } else {
      // No transaction ref — admin must record a manual refund reference.
      paystackRefundRef = req.body?.paystackRefundRef ?? null;
    }

    const updated = await prisma.refund.update({
      where: { id: Number(id) },
      data: {
        status: "Completed",
        paystackRefundRef,
        processedAt: new Date(),
      },
    });

    // Reverse-split the revenue ledger. Negative AdjustmentRefund row offsets
    // any commission Havyn previously recognized on the original payment.
    await recordRefundAdjustment({
      refundNaira: refund.amount,
      refundId: refund.id,
      paymentId: refund.paymentId ?? undefined,
      propertyId: refund.payment?.lease?.propertyId ?? undefined,
      paystackReference: paystackRefundRef ?? undefined,
    });

    await recordAudit({
      action: "refund.processed",
      entityType: "Refund",
      entityId: refund.id,
      after: {
        amount: refund.amount,
        paystackRefundRef,
        processedBy: callerId,
      },
    });

    // Per-admin burst detection — fires only when the caller has crossed the
    // hourly threshold. Best-effort; never blocks the refund response.
    checkAdminRefundBurst(callerId).catch(() => undefined);

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error processing refund: ${error.message}` });
  }
};
