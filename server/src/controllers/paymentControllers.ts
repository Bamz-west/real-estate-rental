import { Request, Response } from "express";
import crypto from "crypto";
import { prisma } from "../lib/prisma";
import {
  initializeTransaction,
  verifyTransaction,
  validateWebhookSignature,
} from "../lib/paystack";
import { sendPaymentReceipt, sendPaymentReceivedManagerNotification, sendPayoutCompletedNotification } from "../lib/email";
import { calculateRentScore } from "../lib/rentScore";
import { handleAppFeeSuccess, handleMoveInPaymentSuccess } from "../lib/paymentHandlers";
import { handleBookingPaymentSuccess } from "../lib/bookingPayments";
import { tripleNotify, resolveUserContact } from "../lib/notifications";
import { generateReceiptPdf, generateGenericReceiptPdf } from "../lib/receiptPdfGenerator";
import { createPayoutsForRentPayment } from "../lib/payoutService";
import {
  getTenantFinancialActivity,
  getOwnerFinancialActivity,
} from "../lib/financialActivity";
import { safeRecordAudit } from "../lib/audit";

// Tolerance (naira) when comparing the amount Paystack reports as paid against
// the amount we expected to be outstanding. Guards against floating-point /
// kobo-rounding noise while still surfacing genuine discrepancies.
const AMOUNT_RECONCILE_TOLERANCE_NAIRA = 1;

/**
 * Compare the verified paid amount against the outstanding balance we expected
 * and, on a material mismatch, record a reconciliation audit event. We do NOT
 * reject the credit — Paystack's verify endpoint is authoritative that money
 * actually arrived — but every over/under payment leaves a durable trail an
 * admin can act on. (audit H-1)
 */
async function reconcilePaidAmount(params: {
  paymentId: number;
  reference: string;
  expectedOutstandingNaira: number;
  amountPaidNaira: number;
  source: "verify" | "webhook";
}): Promise<void> {
  const { paymentId, reference, expectedOutstandingNaira, amountPaidNaira, source } = params;
  const delta = amountPaidNaira - expectedOutstandingNaira;
  if (Math.abs(delta) <= AMOUNT_RECONCILE_TOLERANCE_NAIRA) return;

  await safeRecordAudit({
    action: "payment.amount_mismatch",
    entityType: "Payment",
    entityId: paymentId,
    metadata: {
      reference,
      source,
      expectedOutstandingNaira,
      amountPaidNaira,
      deltaNaira: delta,
      direction: delta > 0 ? "overpaid" : "underpaid",
    },
  });
}

// Generate a unique reference for each transaction
function generateReference(): string {
  return `RNT-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
}

/**
 * Notify the property manager or self-managing landlord when a payment is received.
 * Resolves the correct recipient and sends tripleNotify + email.
 */
async function notifyPropertyOwnerPayment(
  updatedPayment: any,
  amount: number,
  reference: string
): Promise<void> {
  const property = updatedPayment.lease.property;
  const tenant = updatedPayment.lease.tenant;

  // Resolve recipient: manager or self-managing landlord
  let recipientId: string | null = null;
  let recipientType: "manager" | "landlord" | null = null;
  let recipientName: string | null = null;
  let recipientEmail: string | null = null;

  if (property.managerCognitoId) {
    const manager = await prisma.manager.findUnique({
      where: { cognitoId: property.managerCognitoId },
      select: { cognitoId: true, name: true, email: true },
    });
    if (manager) {
      recipientId = manager.cognitoId;
      recipientType = "manager";
      recipientName = manager.name;
      recipientEmail = manager.email;
    }
  }

  // If no manager found (or self-managing landlord), try landlord
  if (!recipientId && property.landlordCognitoId) {
    const landlord = await prisma.landlord.findUnique({
      where: { cognitoId: property.landlordCognitoId },
      select: { cognitoId: true, name: true, email: true },
    });
    if (landlord) {
      recipientId = landlord.cognitoId;
      recipientType = "landlord";
      recipientName = landlord.name;
      recipientEmail = landlord.email;
    }
  }

  if (recipientId && recipientType) {
    await tripleNotify({
      userCognitoId: recipientId,
      userType: recipientType,
      type: "PaymentReceived",
      title: "Rent Payment Received",
      message: `${tenant.name} paid ₦${amount.toLocaleString()} for "${property.name}".`,
      metadata: { paymentId: updatedPayment.id, amount, tenantName: tenant.name, propertyName: property.name },
      socketEvent: "payment_received",
      socketData: { paymentId: updatedPayment.id, amount, tenantName: tenant.name, propertyName: property.name },
      emailFn: recipientEmail
        ? () =>
            sendPaymentReceivedManagerNotification({
              managerEmail: recipientEmail!,
              managerName: recipientName || "",
              tenantName: tenant.name,
              propertyName: property.name,
              amount,
              paymentDate: updatedPayment.paymentDate
                ? new Date(updatedPayment.paymentDate).toLocaleDateString()
                : new Date().toLocaleDateString(),
              reference,
            })
        : undefined,
    });
  }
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
      include: {
        lease: { select: { tenantCognitoId: true, property: { select: { managerCognitoId: true, landlordCognitoId: true } } } },
      },
    });

    if (!payment) {
      res.status(404).json({ message: "Payment not found for this reference" });
      return;
    }

    // Ownership: only the paying tenant (or the property's manager/landlord/admin
    // who is reconciling) may drive verification for this reference.
    const callerId = req.user?.id;
    const callerRole = req.user?.role;
    const isTenant = payment.lease.tenantCognitoId === callerId;
    const isMgr = payment.lease.property.managerCognitoId === callerId;
    const isOwner = payment.lease.property.landlordCognitoId === callerId;
    if (callerRole !== "admin" && !isTenant && !isMgr && !isOwner) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    const verification = await verifyTransaction(reference);

    if (verification.data.status === "success") {
      // Defense-in-depth (audit MEDIUM-2): confirm the verified transaction is
      // the one we asked about and that it carries a sane positive amount before
      // crediting. The payment row is keyed by the unique `reference`, so a
      // mismatch here means Paystack returned a different transaction — refuse
      // to credit on it.
      const verifiedRef = verification.data.reference;
      if (verifiedRef && verifiedRef !== reference) {
        res.status(400).json({ message: "Payment reference mismatch" });
        return;
      }
      const amountPaidNaira = verification.data.amount / 100; // kobo → Naira
      if (!Number.isFinite(amountPaidNaira) || amountPaidNaira <= 0) {
        res.status(400).json({ message: "Invalid payment amount" });
        return;
      }

      // Surface any over/under payment vs. the expected outstanding balance.
      await reconcilePaidAmount({
        paymentId: payment.id,
        reference,
        expectedOutstandingNaira: payment.amountDue - payment.amountPaid,
        amountPaidNaira,
        source: "verify",
      });

      // Idempotent atomic credit — only acts on a non-Paid row so concurrent
      // verify-redirect + webhook deliveries cannot double-credit.
      const upd = await prisma.payment.updateMany({
        where: {
          id: payment.id,
          paymentStatus: { in: ["Pending", "PartiallyPaid", "Overdue"] },
        },
        data: {
          amountPaid: { increment: amountPaidNaira },
          paymentDate: new Date(verification.data.paid_at),
          paymentMethod: `Paystack (${verification.data.channel})`,
        },
      });
      if (upd.count === 0) {
        res.json({ status: "success", message: "Payment already recorded" });
        return;
      }
      const fresh = await prisma.payment.findUnique({ where: { id: payment.id } });
      const finalStatus = (fresh && fresh.amountPaid >= fresh.amountDue) ? "Paid" : "PartiallyPaid";
      const updatedPayment = await prisma.payment.update({
        where: { id: payment.id },
        data: { paymentStatus: finalStatus },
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

      // Notify property manager/landlord about received payment
      await notifyPropertyOwnerPayment(updatedPayment, amountPaidNaira, reference);

      // Recalculate tenant RentScore after payment
      const tenantPayments = await prisma.payment.findMany({
        where: { lease: { tenantCognitoId: updatedPayment.lease.tenant.cognitoId } },
      });
      const newScore = calculateRentScore(tenantPayments);
      await prisma.tenant.update({
        where: { cognitoId: updatedPayment.lease.tenant.cognitoId },
        data: { rentScore: newScore },
      });

      if (updatedPayment.paymentStatus === "Paid") {
        await createPayoutsForRentPayment(updatedPayment.id).catch((err) =>
          console.error("[PAYOUT] Error creating payouts:", err.message)
        );
      }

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
    const signature = req.headers["x-paystack-signature"] as string | undefined;
    // The webhook route is mounted with express.raw(); req.body is a Buffer.
    const rawBuffer: Buffer | undefined = Buffer.isBuffer(req.body) ? req.body : undefined;
    if (!rawBuffer) {
      res.status(400).json({ message: "Raw body required" });
      return;
    }

    if (!validateWebhookSignature(rawBuffer, signature)) {
      res.status(401).json({ message: "Invalid signature" });
      return;
    }

    let event: any;
    try {
      event = JSON.parse(rawBuffer.toString("utf8"));
    } catch {
      res.status(400).json({ message: "Invalid JSON" });
      return;
    }

    if (event.event === "charge.success") {
      const { reference, amount } = event.data;

      // 1. Check rent Payment records
      const payment = await prisma.payment.findUnique({
        where: { reference },
      });

      if (payment && payment.paymentStatus !== "Paid") {
        const amountPaidNaira = amount / 100;

        // Surface any over/under payment vs. the expected outstanding balance.
        await reconcilePaidAmount({
          paymentId: payment.id,
          reference,
          expectedOutstandingNaira: payment.amountDue - payment.amountPaid,
          amountPaidNaira,
          source: "webhook",
        });

        // Atomic idempotent update — only succeeds if the row is still in a
        // non-paid state, preventing duplicate credits from retried webhooks.
        const updateResult = await prisma.payment.updateMany({
          where: {
            id: payment.id,
            paymentStatus: { in: ["Pending", "PartiallyPaid", "Overdue"] },
          },
          data: {
            amountPaid: { increment: amountPaidNaira },
            paymentDate: new Date(event.data.paid_at),
            paymentMethod: `Paystack (${event.data.channel})`,
          },
        });

        if (updateResult.count === 0) {
          // Another webhook beat us to it — treat as already processed.
          res.sendStatus(200);
          return;
        }

        // Recompute terminal status based on the committed amountPaid.
        const fresh = await prisma.payment.findUnique({ where: { id: payment.id } });
        const finalStatus = (fresh && fresh.amountPaid >= fresh.amountDue) ? "Paid" : "PartiallyPaid";
        const updatedPayment = await prisma.payment.update({
          where: { id: payment.id },
          data: { paymentStatus: finalStatus },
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

        // Notify property manager/landlord about received payment
        await notifyPropertyOwnerPayment(updatedPayment, amountPaidNaira, reference);

        if (updatedPayment.paymentStatus === "Paid") {
          await createPayoutsForRentPayment(updatedPayment.id).catch((err) =>
            console.error("[PAYOUT] Webhook payout creation error:", err.message)
          );
        }
      }

      // 2. Check MoveInInvoice references
      // NOTE: these crediting handlers are idempotent (they early-return once
      // the invoice/booking is already Paid), so we intentionally let them THROW
      // on failure. A throw propagates to the outer catch → HTTP 500 → Paystack
      // retries the webhook, rather than us swallowing the error and returning
      // 200 (which would permanently drop the payment — the lease/booking would
      // never be created even though the tenant paid).
      if (!payment) {
        const invoice = await prisma.moveInInvoice.findUnique({
          where: { paystackReference: reference },
        });
        if (invoice && invoice.status !== "Paid") {
          await handleMoveInPaymentSuccess(invoice.id);
        }
      }

      // 3. Check Application fee references
      if (!payment) {
        const application = await prisma.application.findFirst({
          where: { applicationFeeRef: reference },
        });
        if (application && !application.applicationFeePaid) {
          await handleAppFeeSuccess(application.id);
        }
      }

      // 4. Check shortlet Booking references
      if (!payment) {
        const booking = await prisma.booking.findUnique({
          where: { paymentReference: reference },
        });
        if (booking && !booking.paidAt) {
          await handleBookingPaymentSuccess(booking.id, reference);
        }
      }
    }

    // Handle transfer events (payout status updates)
    if (event.event === "transfer.success") {
      const ref = event.data.reference;
      if (ref) {
        // Grab the settling payouts before flipping status so we can email the
        // recipient a "payout sent" receipt. Havyn's own commission payouts
        // ("havyn") have no external recipient, so they're skipped.
        const settled = await prisma.payout.findMany({
          where: { paystackTransferRef: ref },
          select: { recipientCognitoId: true, recipientType: true, amount: true, feeType: true, paystackTransferRef: true },
        });

        await prisma.payout.updateMany({
          where: { paystackTransferRef: ref },
          data: { status: "Completed" },
        });

        for (const p of settled) {
          if (p.recipientType === "havyn") continue;
          const contact = await resolveUserContact(p.recipientCognitoId);
          if (contact?.email) {
            sendPayoutCompletedNotification({
              recipientEmail: contact.email,
              recipientName: contact.name,
              amount: p.amount,
              feeType: p.feeType,
              reference: p.paystackTransferRef ?? undefined,
            }).catch((err) => console.error("Payout email error:", err.message));
          }
        }
      }
    }

    if (event.event === "transfer.failed") {
      const ref = event.data.reference;
      if (ref) {
        await prisma.payout.updateMany({
          where: { paystackTransferRef: ref },
          data: { status: "Failed", failureReason: event.data.reason || "Transfer failed" },
        });
      }
    }

    if (event.event === "transfer.reversed") {
      const ref = event.data.reference;
      if (ref) {
        await prisma.payout.updateMany({
          where: { paystackTransferRef: ref },
          data: { status: "Reversed", failureReason: "Transfer reversed" },
        });
      }
    }

    // Reaching here means the event was processed (or was an event type we
    // intentionally ignore). Acknowledge so Paystack stops retrying.
    res.sendStatus(200);
  } catch (error: any) {
    // A transient failure (DB down, handler threw before committing) must NOT be
    // acknowledged with 200 — that would tell Paystack "handled" and it would
    // never retry, silently dropping the payment. Return 500 so Paystack redelivers.
    // Every crediting path is idempotent, so a redelivery can't double-credit.
    console.error(
      `[WEBHOOK] Paystack webhook processing failed — returning 500 for retry: ${error?.message}`,
      error?.stack
    );
    res.sendStatus(500);
  }
};

/**
 * Create a payment record. Managers schedule rent for tenants.
 * Only the property's manager/landlord may create payment records.
 * Status is always Pending — real money status is written only by Paystack
 * verification/webhook paths.
 * POST /payments
 */
export const createPayment = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      leaseId,
      amountDue,
      dueDate,
      paymentMethod,
    } = req.body;

    const userCognitoId = req.user?.id;
    const userRole = req.user?.role;
    if (!userCognitoId || !userRole) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    // Only managers and landlords can create payment records.
    if (!["manager", "landlord", "admin"].includes(userRole)) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    const lease = await prisma.lease.findUnique({
      where: { id: Number(leaseId) },
      include: {
        tenant: true,
        property: { select: { managerCognitoId: true, landlordCognitoId: true } },
      },
    });

    if (!lease) {
      res.status(404).json({ message: "Lease not found" });
      return;
    }

    // Ownership check — caller must manage or own the property.
    const isManager = lease.property.managerCognitoId === userCognitoId;
    const isLandlord = lease.property.landlordCognitoId === userCognitoId;
    if (userRole !== "admin" && !isManager && !isLandlord) {
      res.status(403).json({ message: "You can only schedule payments for properties you manage" });
      return;
    }

    const amt = Number(amountDue);
    if (!Number.isFinite(amt) || amt <= 0) {
      res.status(400).json({ message: "amountDue must be a positive number" });
      return;
    }

    const payment = await prisma.payment.create({
      data: {
        amountDue: amt,
        amountPaid: 0,
        dueDate: new Date(dueDate),
        paymentDate: new Date(),
        paymentStatus: "Pending",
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
 * Update payment metadata (dueDate, paymentMethod). Managers only.
 * paymentStatus and amountPaid are NEVER writable via this endpoint — they
 * are the authoritative output of the Paystack verification flow.
 * PUT /payments/:id
 */
export const updatePaymentStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { dueDate, paymentMethod } = req.body;

    const userCognitoId = req.user?.id;
    const userRole = req.user?.role;
    if (!userCognitoId || !userRole) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    if (!["manager", "landlord", "admin"].includes(userRole)) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    const existingPayment = await prisma.payment.findUnique({
      where: { id: Number(id) },
      include: {
        lease: {
          select: {
            property: { select: { managerCognitoId: true, landlordCognitoId: true } },
          },
        },
      },
    });

    if (!existingPayment) {
      res.status(404).json({ message: "Payment not found" });
      return;
    }

    const isManager = existingPayment.lease.property.managerCognitoId === userCognitoId;
    const isLandlord = existingPayment.lease.property.landlordCognitoId === userCognitoId;
    if (userRole !== "admin" && !isManager && !isLandlord) {
      res.status(403).json({ message: "You can only update payments for properties you manage" });
      return;
    }

    const payment = await prisma.payment.update({
      where: { id: Number(id) },
      data: {
        ...(dueDate && { dueDate: new Date(dueDate) }),
        ...(paymentMethod && { paymentMethod }),
      },
    });

    res.json(payment);
  } catch (error: any) {
    res.status(500).json({ message: `Error updating payment: ${error.message}` });
  }
};

/**
 * Get all tenant payments for properties managed by the current user.
 * GET /payments/managed
 */
export const getManagedPropertyPayments = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user!.id;
    const role = req.user!.role;
    const { status, propertyId } = req.query;

    // Managers see payments for properties they manage; landlords see payments
    // for properties they own. Admins see everything.
    const propertyFilter: any =
      role === "admin"
        ? {}
        : role === "landlord"
        ? { landlordCognitoId: cognitoId }
        : { managerCognitoId: cognitoId };

    const where: any = {
      lease: { property: propertyFilter },
    };

    if (status) {
      where.paymentStatus = status as string;
    }
    if (propertyId) {
      where.lease.propertyId = Number(propertyId);
    }

    const payments = await prisma.payment.findMany({
      where,
      include: {
        lease: {
          include: {
            property: { select: { id: true, name: true } },
            tenant: { select: { name: true, email: true, cognitoId: true } },
          },
        },
      },
      orderBy: { dueDate: "desc" },
    });

    res.json(payments);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching managed payments: ${error.message}` });
  }
};

/**
 * Get overdue payments.
 * GET /payments/overdue
 */
export const getOverduePayments = async (req: Request, res: Response): Promise<void> => {
  try {
    const today = new Date();

    // Read-only: this is a GET, so it must not mutate state. The transition of
    // Pending → Overdue is owned by the cron job (markOverduePayments). We
    // include both not-yet-flipped (Pending past due) and already-Overdue rows
    // so the view is complete regardless of when cron last ran.
    const overduePayments = await prisma.payment.findMany({
      where: {
        dueDate: { lt: today },
        paymentStatus: { in: ["Pending", "PartiallyPaid", "Overdue"] },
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

    res.json(overduePayments);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching overdue payments: ${error.message}` });
  }
};

/**
 * Download a payment receipt as PDF.
 * GET /payments/:id/receipt/pdf
 * Accessible by: tenant (own payment), manager (managed property), landlord (owned property)
 */
export const downloadPaymentReceipt = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const cognitoId = req.user?.id;

    if (!cognitoId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const payment = await prisma.payment.findUnique({
      where: { id: Number(id) },
      include: {
        lease: {
          include: {
            property: {
              include: { location: true },
            },
            tenant: true,
          },
        },
      },
    });

    if (!payment) {
      res.status(404).json({ message: "Payment not found" });
      return;
    }

    // Authorization: tenant, manager, or landlord of the property
    const isTenant = payment.lease.tenantCognitoId === cognitoId;
    const isManager = payment.lease.property.managerCognitoId === cognitoId;
    const isLandlord = payment.lease.property.landlordCognitoId === cognitoId;

    if (!isTenant && !isManager && !isLandlord) {
      res.status(403).json({ message: "You do not have access to this receipt" });
      return;
    }

    const pdfBuffer = await generateReceiptPdf(payment as any);

    const filename = `receipt-${payment.reference || payment.id}.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(pdfBuffer);
  } catch (error: any) {
    res.status(500).json({ message: `Error generating receipt PDF: ${error.message}` });
  }
};

/**
 * Unified money timeline for the calling user.
 * GET /payments/activity
 * Tenant sees their fees/rent/refunds; manager/landlord/admin see collections + payouts.
 */
export const getFinancialActivity = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user!.id;
    const role = req.user!.role;
    const entries =
      role === "tenant"
        ? await getTenantFinancialActivity(cognitoId)
        : await getOwnerFinancialActivity(
            cognitoId,
            role as "manager" | "landlord" | "admin"
          );
    res.json(entries);
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching financial activity: ${error.message}` });
  }
};

/**
 * Receipt for an application fee or a move-in invoice (events that aren't a
 * Payment row). GET /payments/receipt/:type/:refId  (type: application-fee | move-in)
 */
export const downloadFinancialReceipt = async (req: Request, res: Response): Promise<void> => {
  try {
    const { type, refId } = req.params;
    const cognitoId = req.user!.id;
    const role = req.user!.role;
    const id = Number(refId);

    const canAccessProperty = (p: { managerCognitoId: string; landlordCognitoId: string | null }) =>
      role === "admin" || p.managerCognitoId === cognitoId || p.landlordCognitoId === cognitoId;

    if (type === "application-fee") {
      const app = await prisma.application.findUnique({
        where: { id },
        include: { property: { include: { location: true } }, tenant: true },
      });
      if (!app || !app.applicationFeePaid) {
        res.status(404).json({ message: "Paid application fee not found" });
        return;
      }
      if (role === "tenant" ? app.tenantCognitoId !== cognitoId : !canAccessProperty(app.property)) {
        res.status(403).json({ message: "Access denied" });
        return;
      }
      const pdf = await generateGenericReceiptPdf({
        receiptTitle: "APPLICATION FEE RECEIPT",
        reference: app.applicationFeeRef || `APPFEE-${app.id}`,
        date: new Date(),
        status: "Paid",
        payerName: app.tenant.name,
        payerEmail: app.tenant.email,
        propertyName: app.property.name,
        propertyAddress: `${app.property.location.address}, ${app.property.location.city}`,
        lineItems: [{ label: "Application Fee", amount: app.property.applicationFee }],
        total: app.property.applicationFee,
      });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="application-fee-${app.id}.pdf"`);
      res.send(pdf);
      return;
    }

    if (type === "move-in") {
      const inv = await prisma.moveInInvoice.findUnique({
        where: { id },
        include: {
          application: { include: { tenant: true, property: { include: { location: true } } } },
          lease: { include: { tenant: true, property: { include: { location: true } } } },
        },
      });
      const property = inv?.application?.property ?? inv?.lease?.property;
      const invTenant = inv?.application?.tenant ?? inv?.lease?.tenant;
      if (!inv || inv.status !== "Paid" || !property || !invTenant) {
        res.status(404).json({ message: "Paid move-in invoice not found" });
        return;
      }
      if (role === "tenant" ? inv.tenantCognitoId !== cognitoId : !canAccessProperty(property)) {
        res.status(403).json({ message: "Access denied" });
        return;
      }
      const pdf = await generateGenericReceiptPdf({
        receiptTitle: "MOVE-IN PAYMENT RECEIPT",
        reference: inv.paystackReference || `MOVEIN-${inv.id}`,
        date: inv.paidAt || inv.createdAt,
        status: "Paid",
        payerName: invTenant.name,
        payerEmail: invTenant.email,
        propertyName: property.name,
        propertyAddress: `${property.location.address}, ${property.location.city}`,
        lineItems: [
          { label: "First Period Rent", amount: inv.rentAmount },
          { label: "Agency Fee", amount: inv.agencyFee || 0 },
          { label: "Legal Fee", amount: inv.legalFee || 0 },
          { label: "Service Charge", amount: inv.serviceFee || 0 },
          { label: "Security Deposit", amount: inv.securityDeposit || 0 },
        ],
        total: inv.totalAmount,
      });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="move-in-${inv.id}.pdf"`);
      res.send(pdf);
      return;
    }

    res.status(400).json({ message: "Unknown receipt type" });
  } catch (error: any) {
    res.status(500).json({ message: `Error generating receipt: ${error.message}` });
  }
};
