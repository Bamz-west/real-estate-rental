import { Request, Response } from "express";
import crypto from "crypto";
import { prisma } from "../lib/prisma";
import {
  initializeTransaction,
  verifyTransaction,
  validateWebhookSignature,
} from "../lib/paystack";
import { sendPaymentReceipt } from "../lib/email";
import { calculateRentScore } from "../lib/rentScore";
import { handleAppFeeSuccess, handleMoveInPaymentSuccess } from "../lib/paymentHandlers";
import { tripleNotify } from "../lib/notifications";

// Generate a unique reference for each transaction
function generateReference(): string {
  return `RNT-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
}

/**
 * Initialize a Paystack payment for a pending payment record.
 * POST /payments/:id/pay
 */
export const initiatePaystackPayment = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const tenantCognitoId = req.user?.id;

    const payment = await prisma.payment.findUnique({
      where: { id: Number(id) },
      include: {
        lease: {
          include: { tenant: true, property: true },
        },
      },
    });

    if (!payment) {
      res.status(404).json({ message: "Payment not found" });
      return;
    }

    // Verify the tenant owns this payment's lease
    if (payment.lease.tenantCognitoId !== tenantCognitoId) {
      res.status(403).json({ message: "You can only pay for your own leases" });
      return;
    }

    if (payment.paymentStatus === "Paid") {
      res.status(400).json({ message: "This payment has already been completed" });
      return;
    }

    const amountToPay = payment.amountDue - payment.amountPaid;
    if (amountToPay <= 0) {
      res.status(400).json({ message: "No amount outstanding" });
      return;
    }

    const reference = generateReference();
    const callbackUrl = `${process.env.CLIENT_URL}/payments/verify?reference=${reference}`;

    const paystackResponse = await initializeTransaction({
      email: payment.lease.tenant.email,
      amount: amountToPay,
      reference,
      callback_url: callbackUrl,
      metadata: {
        paymentId: payment.id,
        leaseId: payment.leaseId,
        propertyName: payment.lease.property.name,
      },
    });

    // Store the reference on the payment record
    await prisma.payment.update({
      where: { id: payment.id },
      data: { reference },
    });

    res.json({
      authorization_url: paystackResponse.data.authorization_url,
      reference: paystackResponse.data.reference,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error initiating payment: ${error.message}` });
  }
};

/**
 * Verify a Paystack payment after redirect.
 * GET /payments/verify?reference=xxx
 */
export const verifyPaystackPayment = async (req: Request, res: Response): Promise<void> => {
  try {
    const { reference } = req.query;

    if (!reference || typeof reference !== "string") {
      res.status(400).json({ message: "Reference is required" });
      return;
    }

    const payment = await prisma.payment.findUnique({
      where: { reference },
    });

    if (!payment) {
      res.status(404).json({ message: "Payment not found for this reference" });
      return;
    }

    const verification = await verifyTransaction(reference);

    if (verification.data.status === "success") {
      const amountPaidNaira = verification.data.amount / 100; // kobo → Naira
      const totalPaid = payment.amountPaid + amountPaidNaira;

      const updatedPayment = await prisma.payment.update({
        where: { id: payment.id },
        data: {
          amountPaid: totalPaid,
          paymentStatus: totalPaid >= payment.amountDue ? "Paid" : "PartiallyPaid",
          paymentDate: new Date(verification.data.paid_at),
          paymentMethod: `Paystack (${verification.data.channel})`,
        },
        include: {
          lease: {
            include: { tenant: true, property: true },
          },
        },
      });

      // Triple-notify tenant: payment received
      await tripleNotify({
        userCognitoId: updatedPayment.lease.tenantCognitoId,
        userType: "tenant",
        type: "PaymentReceived",
        title: "Payment Received",
        message: `Your payment of ₦${amountPaidNaira.toLocaleString()} for "${updatedPayment.lease.property.name}" has been received.`,
        metadata: { paymentId: payment.id, amount: amountPaidNaira, propertyName: updatedPayment.lease.property.name },
        socketEvent: "payment_received",
        socketData: { paymentId: payment.id, amount: amountPaidNaira, propertyName: updatedPayment.lease.property.name },
        emailFn: () =>
          sendPaymentReceipt({
            tenantEmail: updatedPayment.lease.tenant.email,
            tenantName: updatedPayment.lease.tenant.name,
            propertyName: updatedPayment.lease.property.name,
            amount: amountPaidNaira,
            paymentDate: new Date(verification.data.paid_at).toLocaleDateString(),
            reference,
          }),
      });

      // Recalculate tenant RentScore after payment
      const tenantPayments = await prisma.payment.findMany({
        where: { lease: { tenantCognitoId: updatedPayment.lease.tenant.cognitoId } },
      });
      const newScore = calculateRentScore(tenantPayments);
      await prisma.tenant.update({
        where: { cognitoId: updatedPayment.lease.tenant.cognitoId },
        data: { rentScore: newScore },
      });

      res.json({ status: "success", message: "Payment verified successfully" });
    } else {
      res.json({ status: verification.data.status, message: "Payment was not successful" });
    }
  } catch (error: any) {
    res.status(500).json({ message: `Error verifying payment: ${error.message}` });
  }
};

/**
 * Paystack webhook handler.
 * POST /payments/webhook
 * Paystack sends events here — we verify the signature and update payment records.
 */
export const paystackWebhook = async (req: Request, res: Response): Promise<void> => {
  try {
    const signature = req.headers["x-paystack-signature"] as string;
    const rawBody = JSON.stringify(req.body);

    if (!validateWebhookSignature(rawBody, signature)) {
      res.status(401).json({ message: "Invalid signature" });
      return;
    }

    const event = req.body;

    if (event.event === "charge.success") {
      const { reference, amount } = event.data;

      // 1. Check rent Payment records
      const payment = await prisma.payment.findUnique({
        where: { reference },
      });

      if (payment && payment.paymentStatus !== "Paid") {
        const amountPaidNaira = amount / 100;
        const totalPaid = payment.amountPaid + amountPaidNaira;

        const updatedPayment = await prisma.payment.update({
          where: { id: payment.id },
          data: {
            amountPaid: totalPaid,
            paymentStatus: totalPaid >= payment.amountDue ? "Paid" : "PartiallyPaid",
            paymentDate: new Date(event.data.paid_at),
            paymentMethod: `Paystack (${event.data.channel})`,
          },
          include: {
            lease: {
              include: { tenant: true, property: true },
            },
          },
        });

        // Triple-notify tenant: payment received
        await tripleNotify({
          userCognitoId: updatedPayment.lease.tenantCognitoId,
          userType: "tenant",
          type: "PaymentReceived",
          title: "Payment Received",
          message: `Your payment of ₦${amountPaidNaira.toLocaleString()} for "${updatedPayment.lease.property.name}" has been received.`,
          metadata: { paymentId: payment.id, amount: amountPaidNaira, propertyName: updatedPayment.lease.property.name },
          socketEvent: "payment_received",
          socketData: { paymentId: payment.id, amount: amountPaidNaira, propertyName: updatedPayment.lease.property.name },
          emailFn: () =>
            sendPaymentReceipt({
              tenantEmail: updatedPayment.lease.tenant.email,
              tenantName: updatedPayment.lease.tenant.name,
              propertyName: updatedPayment.lease.property.name,
              amount: amountPaidNaira,
              paymentDate: new Date(event.data.paid_at).toLocaleDateString(),
              reference,
            }),
        });
      }

      // 2. Check MoveInInvoice references
      if (!payment) {
        const invoice = await prisma.moveInInvoice.findUnique({
          where: { paystackReference: reference },
        });
        if (invoice && invoice.status !== "Paid") {
          await handleMoveInPaymentSuccess(invoice.id).catch((err) =>
            console.error("Webhook move-in handler error:", err.message)
          );
        }
      }

      // 3. Check Application fee references
      if (!payment) {
        const application = await prisma.application.findFirst({
          where: { applicationFeeRef: reference },
        });
        if (application && !application.applicationFeePaid) {
          await handleAppFeeSuccess(application.id).catch((err) =>
            console.error("Webhook app fee handler error:", err.message)
          );
        }
      }
    }

    // Always respond 200 to Paystack
    res.sendStatus(200);
  } catch (error: any) {
    // Still respond 200 so Paystack doesn't retry
    res.sendStatus(200);
  }
};

/**
 * Create a payment record (for managers scheduling rent).
 * POST /payments
 */
export const createPayment = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      leaseId,
      amountDue,
      amountPaid,
      dueDate,
      paymentDate,
      paymentMethod,
    } = req.body;

    const lease = await prisma.lease.findUnique({
      where: { id: Number(leaseId) },
      include: { tenant: true },
    });

    if (!lease) {
      res.status(404).json({ message: "Lease not found" });
      return;
    }

    let paymentStatus: "Paid" | "PartiallyPaid" | "Pending" = "Pending";
    if (amountPaid >= amountDue) {
      paymentStatus = "Paid";
    } else if (amountPaid > 0) {
      paymentStatus = "PartiallyPaid";
    }

    const payment = await prisma.payment.create({
      data: {
        amountDue: Number(amountDue),
        amountPaid: Number(amountPaid),
        dueDate: new Date(dueDate),
        paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
        paymentStatus,
        paymentMethod: paymentMethod || null,
        leaseId: Number(leaseId),
      },
      include: {
        lease: {
          include: {
            property: true,
            tenant: true,
          },
        },
      },
    });

    res.status(201).json(payment);
  } catch (error: any) {
    res.status(500).json({ message: `Error creating payment: ${error.message}` });
  }
};

/**
 * Update payment status manually.
 * PUT /payments/:id
 */
export const updatePaymentStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { amountPaid, paymentDate, paymentMethod, paymentStatus } = req.body;

    const existingPayment = await prisma.payment.findUnique({
      where: { id: Number(id) },
    });

    if (!existingPayment) {
      res.status(404).json({ message: "Payment not found" });
      return;
    }

    const newAmountPaid = amountPaid !== undefined ? Number(amountPaid) : existingPayment.amountPaid;
    let status = paymentStatus;
    if (!status) {
      if (newAmountPaid >= existingPayment.amountDue) {
        status = "Paid";
      } else if (newAmountPaid > 0) {
        status = "PartiallyPaid";
      } else {
        status = existingPayment.paymentStatus;
      }
    }

    const payment = await prisma.payment.update({
      where: { id: Number(id) },
      data: {
        ...(amountPaid !== undefined && { amountPaid: Number(amountPaid) }),
        ...(paymentDate && { paymentDate: new Date(paymentDate) }),
        ...(paymentMethod && { paymentMethod }),
        paymentStatus: status,
      },
    });

    res.json(payment);
  } catch (error: any) {
    res.status(500).json({ message: `Error updating payment: ${error.message}` });
  }
};

/**
 * Get overdue payments.
 * GET /payments/overdue
 */
export const getOverduePayments = async (req: Request, res: Response): Promise<void> => {
  try {
    const today = new Date();

    const overduePayments = await prisma.payment.findMany({
      where: {
        dueDate: { lt: today },
        paymentStatus: { in: ["Pending", "PartiallyPaid"] },
      },
      include: {
        lease: {
          include: {
            property: { include: { location: true } },
            tenant: true,
          },
        },
      },
      orderBy: { dueDate: "asc" },
    });

    await prisma.payment.updateMany({
      where: {
        dueDate: { lt: today },
        paymentStatus: "Pending",
      },
      data: {
        paymentStatus: "Overdue",
      },
    });

    res.json(overduePayments);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching overdue payments: ${error.message}` });
  }
};
