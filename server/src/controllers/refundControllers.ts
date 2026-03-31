import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { RefundReason, CancellationPolicy } from "@prisma/client";
import { tripleNotify } from "../lib/notifications";

// ─── Cancellation refund percentage ──────────────────────────
function getRefundPercentage(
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
    const { paystackRefundRef } = req.body;

    const refund = await prisma.refund.findUnique({
      where: { id: Number(id) },
    });

    if (!refund) {
      res.status(404).json({ message: "Refund not found" });
      return;
    }

    if (refund.status !== "Approved") {
      res.status(400).json({ message: "Refund must be approved first" });
      return;
    }

    const updated = await prisma.refund.update({
      where: { id: Number(id) },
      data: {
        status: "Completed",
        paystackRefundRef: paystackRefundRef || null,
        processedAt: new Date(),
      },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error processing refund: ${error.message}` });
  }
};
