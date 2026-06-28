import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { firstPeriodRent } from "../lib/rentPeriod";
import { legalFeeForProperty, havynAgencyFee, independentAgencyFee } from "../lib/fees";
import { isHavynAgent } from "../lib/havynAgent";
import { getLandlordAgencyDiscount } from "../lib/landlordPerks";
import {
  createSubaccount,
  createTransferRecipient,
  resolveAccountNumber,
  listBanks,
  createSplitGroup,
  initializeTransaction,
  verifyTransaction,
} from "../lib/paystack";
import crypto from "crypto";
import { handleMoveInPaymentSuccess } from "../lib/paymentHandlers";
import { tripleNotify } from "../lib/notifications";
import {
  triggerPayoutTransfer,
  retryFailedPayout,
} from "../lib/payoutService";
import { LANDLORD_SUBSCRIPTION_TIERS } from "../lib/landlordSubscriptionTiers";

// ─── List Nigerian Banks ────────────────────────────────────
export const getBanks = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const result = await listBanks();
    res.json(result.data);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching banks: ${error.message}` });
  }
};

// ─── Resolve Account Number ─────────────────────────────────
export const resolveAccount = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { accountNumber, bankCode } = req.query;
    if (!accountNumber || !bankCode) {
      res
        .status(400)
        .json({ message: "accountNumber and bankCode are required" });
      return;
    }

    const result = await resolveAccountNumber({
      account_number: accountNumber as string,
      bank_code: bankCode as string,
    });

    res.json(result.data);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error resolving account: ${error.message}` });
  }
};

// ─── Save Payout Account ────────────────────────────────────
export const savePayoutAccount = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const cognitoId = req.user!.id;
    const { userType, bankName, accountNumber, accountName, bankCode } =
      req.body;

    if (!["manager", "landlord"].includes(userType)) {
      res
        .status(400)
        .json({ message: "userType must be manager or landlord" });
      return;
    }

    // Create Paystack subaccount for split payments
    let subaccountCode: string | null = null;
    try {
      const subResult = await createSubaccount({
        business_name: accountName,
        bank_code: bankCode,
        account_number: accountNumber,
        percentage_charge: 0, // splits configured per-property
      });
      subaccountCode = subResult.data.subaccount_code;
    } catch (err: any) {
      console.error("Subaccount creation failed:", err.message);
    }

    // Create transfer recipient for direct transfers
    let recipientCode: string | null = null;
    try {
      const recipientResult = await createTransferRecipient({
        type: "nuban",
        name: accountName,
        account_number: accountNumber,
        bank_code: bankCode,
      });
      recipientCode = recipientResult.data.recipient_code;
    } catch (err: any) {
      console.error("Recipient creation failed:", err.message);
    }

    const account = await prisma.payoutAccount.upsert({
      where: {
        cognitoId_userType: { cognitoId, userType },
      },
      update: {
        bankName,
        accountNumber,
        accountName,
        paystackSubaccountCode: subaccountCode,
        paystackRecipientCode: recipientCode,
        isVerified: !!subaccountCode || !!recipientCode,
      },
      create: {
        cognitoId,
        userType,
        bankName,
        accountNumber,
        accountName,
        paystackSubaccountCode: subaccountCode,
        paystackRecipientCode: recipientCode,
        isVerified: !!subaccountCode || !!recipientCode,
      },
    });

    res.json(account);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error saving payout account: ${error.message}` });
  }
};

// ─── Get My Payout Account ──────────────────────────────────
export const getMyPayoutAccount = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const cognitoId = req.user!.id;
    const { userType } = req.query;

    const account = await prisma.payoutAccount.findUnique({
      where: {
        cognitoId_userType: {
          cognitoId,
          userType: (userType as string) || "manager",
        },
      },
    });

    res.json(account);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching payout account: ${error.message}` });
  }
};

// ─── Configure Property Payment Split ───────────────────────
export const configurePropertySplit = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { propertyId, havynPercentage, agentPercentage } = req.body;
    const userRole = req.user?.role;
    const userCognitoId = req.user?.id;

    const property = await prisma.property.findUnique({
      where: { id: Number(propertyId) },
      include: { manager: true },
    });

    if (!property) {
      res.status(404).json({ message: "Property not found" });
      return;
    }

    // Ownership gate: only the property's manager, its landlord, or an admin
    // may configure its payment split.
    if (userRole === "manager") {
      if (property.managerCognitoId !== userCognitoId) {
        res.status(403).json({ message: "You can only configure splits for your own properties" });
        return;
      }
    } else if (userRole === "landlord") {
      if (property.landlordCognitoId !== userCognitoId) {
        res.status(403).json({ message: "You can only configure splits for your own properties" });
        return;
      }

      const landlordSub = await prisma.landlordSubscription.findFirst({
        where: { landlordCognitoId: userCognitoId!, status: "Active" },
        orderBy: { startDate: "desc" },
      });
      const plan = landlordSub?.plan || "Basic";
      const tierConfig = LANDLORD_SUBSCRIPTION_TIERS[plan];

      if (!tierConfig.hasCustomSplitPercent) {
        res.status(403).json({
          message: "Custom split configuration requires a Professional or Portfolio subscription.",
          code: "SPLIT_CONFIG_UPGRADE_REQUIRED",
          currentPlan: plan,
        });
        return;
      }
    } else if (userRole !== "admin") {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    const havynPct = havynPercentage ?? 3.0;
    const agentPct = agentPercentage ?? 10.0;
    const landlordPct = 100 - havynPct - agentPct;

    if (landlordPct < 0) {
      res
        .status(400)
        .json({ message: "Total percentages cannot exceed 100%" });
      return;
    }

    // Try to create Paystack split group
    let splitGroupCode: string | null = null;
    const agentAccount = await prisma.payoutAccount.findFirst({
      where: { cognitoId: property.managerCognitoId, userType: "manager" },
    });

    let landlordAccount = null;
    if (property.landlordCognitoId) {
      landlordAccount = await prisma.payoutAccount.findFirst({
        where: {
          cognitoId: property.landlordCognitoId,
          userType: "landlord",
        },
      });
    }

    const subaccounts: Array<{ subaccount: string; share: number }> = [];
    if (agentAccount?.paystackSubaccountCode) {
      subaccounts.push({
        subaccount: agentAccount.paystackSubaccountCode,
        share: agentPct,
      });
    }
    if (landlordAccount?.paystackSubaccountCode) {
      subaccounts.push({
        subaccount: landlordAccount.paystackSubaccountCode,
        share: landlordPct,
      });
    }

    if (subaccounts.length > 0) {
      try {
        const splitResult = await createSplitGroup({
          name: `Property ${property.id} - ${property.name}`,
          type: "percentage",
          currency: "NGN",
          subaccounts,
          bearer_type: "account",
        });
        splitGroupCode = splitResult.data.split_code;
      } catch (err: any) {
        console.error("Split group creation failed:", err.message);
      }
    }

    const split = await prisma.paymentSplit.upsert({
      where: { propertyId: Number(propertyId) },
      update: {
        havynPercentage: havynPct,
        agentPercentage: agentPct,
        landlordPercentage: landlordPct,
        paystackSplitGroupCode: splitGroupCode,
      },
      create: {
        propertyId: Number(propertyId),
        havynPercentage: havynPct,
        agentPercentage: agentPct,
        landlordPercentage: landlordPct,
        paystackSplitGroupCode: splitGroupCode,
      },
    });

    res.json(split);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error configuring split: ${error.message}` });
  }
};

// ─── Get Property Split Config ──────────────────────────────
export const getPropertySplit = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { propertyId } = req.params;

    const split = await prisma.paymentSplit.findUnique({
      where: { propertyId: Number(propertyId) },
    });

    res.json(split);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching split: ${error.message}` });
  }
};

// ─── Generate Move-In Invoice ───────────────────────────────
export const generateMoveInInvoice = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { leaseId } = req.body;
    const callerId = req.user?.id;
    const callerRole = req.user?.role;
    if (!callerId || !callerRole) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const lease = await prisma.lease.findUnique({
      where: { id: Number(leaseId) },
      include: { property: true },
    });

    if (!lease) {
      res.status(404).json({ message: "Lease not found" });
      return;
    }

    const isMgr = lease.property.managerCognitoId === callerId;
    const isOwner = lease.property.landlordCognitoId === callerId;
    if (callerRole !== "admin" && !isMgr && !isOwner) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    // Check for existing invoice
    const existing = await prisma.moveInInvoice.findFirst({
      where: { leaseId: lease.id },
    });

    if (existing) {
      res.json(existing);
      return;
    }

    const p = lease.property;
    // Bill the first scheduled period, capped to the lease term (matches the
    // move-in invoice + payment-schedule builder).
    const rentAmount = firstPeriodRent(p, lease.startDate, lease.endDate, lease.unitsLeased);
    const agencyFee = isHavynAgent(p.managerCognitoId)
      ? havynAgencyFee(p, await getLandlordAgencyDiscount(p.landlordCognitoId), lease.unitsLeased)
      : independentAgencyFee(p, p.agencyFeePct, lease.unitsLeased);
    const legalFee = legalFeeForProperty(p, lease.unitsLeased);
    const serviceFee = p.serviceFee || null;
    const securityDeposit = lease.deposit;

    const totalAmount =
      rentAmount +
      (agencyFee || 0) +
      (legalFee || 0) +
      (serviceFee || 0) +
      (securityDeposit || 0);

    const invoice = await prisma.moveInInvoice.create({
      data: {
        leaseId: lease.id,
        tenantCognitoId: lease.tenantCognitoId,
        rentAmount,
        agencyFee,
        legalFee,
        serviceFee,
        securityDeposit,
        totalAmount,
      },
    });

    res.status(201).json(invoice);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error generating invoice: ${error.message}` });
  }
};

// ─── Get Move-In Invoice ────────────────────────────────────
export const getMoveInInvoice = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { leaseId } = req.params;
    const callerId = req.user?.id;
    const callerRole = req.user?.role;
    if (!callerId || !callerRole) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const invoice = await prisma.moveInInvoice.findFirst({
      where: { leaseId: Number(leaseId) },
      include: {
        lease: {
          include: {
            property: { include: { location: true } },
            tenant: { select: { name: true, email: true, cognitoId: true } },
          },
        },
      },
    });

    if (!invoice) {
      res.status(404).json({ message: "Invoice not found" });
      return;
    }

    const isTenant = invoice.lease?.tenant.cognitoId === callerId;
    const isMgr = invoice.lease?.property?.managerCognitoId === callerId;
    const isOwner = invoice.lease?.property?.landlordCognitoId === callerId;
    if (callerRole !== "admin" && !isTenant && !isMgr && !isOwner) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    res.json(invoice);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching invoice: ${error.message}` });
  }
};

// ─── Get My Invoices (Tenant) ───────────────────────────────
export const getMyInvoices = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const tenantCognitoId = req.user!.id;

    const invoices = await prisma.moveInInvoice.findMany({
      where: { tenantCognitoId },
      include: {
        lease: {
          include: {
            property: { select: { name: true } },
          },
        },
        application: {
          include: {
            property: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(invoices);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching invoices: ${error.message}` });
  }
};

// ─── Pay Move-In Invoice ───────────────────────────────────
export const payMoveInInvoice = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const cognitoId = req.user?.id;
    if (!cognitoId) { res.status(401).json({ message: "Unauthorized" }); return; }

    const invoice = await prisma.moveInInvoice.findUnique({
      where: { id: Number(id) },
      include: {
        application: { include: { tenant: true } },
        lease: { include: { tenant: true } },
      },
    });

    if (!invoice) { res.status(404).json({ message: "Invoice not found" }); return; }
    if (invoice.tenantCognitoId !== cognitoId) {
      res.status(403).json({ message: "This invoice does not belong to you" }); return;
    }
    if (invoice.status === "Paid") {
      res.status(400).json({ message: "Invoice already paid" }); return;
    }

    const reference = `MOVIN-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    // Move-in invoices carry an application; renewal invoices carry a lease.
    const tenantEmail =
      invoice.application?.tenant?.email || invoice.lease?.tenant?.email || "";
    const callbackUrl = `${process.env.APP_URL || "https://havyn.ng"}/tenants/invoices?verify_movein=${reference}&invoice_id=${invoice.id}`;

    const paystackResult = await initializeTransaction({
      email: tenantEmail,
      amount: invoice.totalAmount,
      reference,
      callback_url: callbackUrl,
      metadata: { invoiceId: invoice.id, type: "move_in_payment" },
    });

    await prisma.moveInInvoice.update({
      where: { id: invoice.id },
      data: { paystackReference: reference },
    });

    res.json({
      authorization_url: paystackResult.data.authorization_url,
      reference,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error initiating move-in payment: ${error.message}` });
  }
};

// ─── Verify Move-In Payment ───────────────────────────────
export const verifyMoveInPayment = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { reference } = req.query;
    if (!reference) { res.status(400).json({ message: "Reference required" }); return; }

    const paystackResult = await verifyTransaction(reference as string);
    if (paystackResult.data.status !== "success") {
      res.status(400).json({ message: "Payment not successful" }); return;
    }

    const invoice = await prisma.moveInInvoice.findUnique({
      where: { paystackReference: reference as string },
    });

    if (!invoice) { res.status(404).json({ message: "Invoice not found" }); return; }

    const result = await handleMoveInPaymentSuccess(invoice.id);
    if (result.alreadyProcessed) {
      res.json({ message: "Already processed", leaseId: result.leaseId });
      return;
    }

    res.json({ message: "Move-in paid, lease created", leaseId: result.leaseId });
  } catch (error: any) {
    res.status(500).json({ message: `Error verifying move-in payment: ${error.message}` });
  }
};

// ─── Escrow: Hold Deposit ───────────────────────────────────
// Admin only. The tenant identifier is derived from the lease/booking, never
// accepted from the body.
export const holdDeposit = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    if (req.user?.role !== "admin") {
      res.status(403).json({ message: "Access Denied" });
      return;
    }

    const { leaseId, bookingId, amount, type } = req.body;
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      res.status(400).json({ message: "amount must be a positive number" });
      return;
    }
    if (!leaseId && !bookingId) {
      res.status(400).json({ message: "Must provide leaseId or bookingId" });
      return;
    }

    let tenantCognitoId: string | null = null;
    if (leaseId) {
      const lease = await prisma.lease.findUnique({
        where: { id: Number(leaseId) },
        select: { tenantCognitoId: true },
      });
      if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }
      tenantCognitoId = lease.tenantCognitoId;
    } else {
      const booking = await prisma.booking.findUnique({
        where: { id: Number(bookingId) },
        select: { tenantCognitoId: true },
      });
      if (!booking) { res.status(404).json({ message: "Booking not found" }); return; }
      tenantCognitoId = booking.tenantCognitoId;
    }

    const escrow = await prisma.escrowHold.create({
      data: {
        leaseId: leaseId ? Number(leaseId) : null,
        bookingId: bookingId ? Number(bookingId) : null,
        tenantCognitoId: tenantCognitoId!,
        amount: amt,
        type: type || "SecurityDeposit",
      },
    });

    res.status(201).json(escrow);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error creating escrow hold: ${error.message}` });
  }
};

// ─── Escrow: Release Deposit ────────────────────────────────
export const releaseDeposit = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const { releasedAmount, deductionAmount, deductionReason } = req.body;

    const escrow = await prisma.escrowHold.findUnique({
      where: { id: Number(id) },
    });

    if (!escrow) {
      res.status(404).json({ message: "Escrow hold not found" });
      return;
    }

    if (escrow.status !== "Held") {
      res
        .status(400)
        .json({ message: "Escrow is not in Held status" });
      return;
    }

    const released = releasedAmount ? Number(releasedAmount) : escrow.amount;
    const deducted = deductionAmount ? Number(deductionAmount) : 0;
    const status =
      deducted > 0 && released < escrow.amount
        ? "PartialRelease"
        : "Released";

    const updated = await prisma.escrowHold.update({
      where: { id: Number(id) },
      data: {
        status,
        releasedAmount: released,
        deductionAmount: deducted || null,
        deductionReason: deductionReason || null,
        releasedAt: new Date(),
      },
      include: {
        lease: { include: { property: { select: { name: true } } } },
        booking: { include: { property: { select: { name: true } } } },
      },
    });

    // Triple-notify tenant: deposit released
    const propertyName = updated.lease?.property?.name || updated.booking?.property?.name || "your property";
    await tripleNotify({
      userCognitoId: escrow.tenantCognitoId,
      userType: "tenant",
      type: "DepositHeld",
      title: status === "Released" ? "Deposit Released" : "Deposit Partially Released",
      message: `Your deposit of ₦${released.toLocaleString()} for "${propertyName}" has been released.${deducted > 0 ? ` Deduction: ₦${deducted.toLocaleString()} (${deductionReason || "damages"}).` : ""}`,
      metadata: { escrowId: escrow.id, propertyName, releasedAmount: released, deductionAmount: deducted },
      socketEvent: "deposit_released",
      socketData: { escrowId: escrow.id, propertyName, releasedAmount: released, deductionAmount: deducted },
    });

    res.json(updated);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error releasing deposit: ${error.message}` });
  }
};

// ─── Get Escrow Holds ───────────────────────────────────────
export const getEscrowHolds = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { tenantCognitoId, status } = req.query;
    const cognitoId = req.user!.id;
    const userRole = req.user!.role;

    const where: any = {};
    if (userRole === "tenant") {
      where.tenantCognitoId = cognitoId;
    } else if (tenantCognitoId) {
      where.tenantCognitoId = tenantCognitoId;
    }
    if (status) {
      where.status = status;
    }

    const escrows = await prisma.escrowHold.findMany({
      where,
      include: {
        lease: {
          include: { property: { select: { name: true } } },
        },
        booking: {
          include: { property: { select: { name: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(escrows);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching escrow holds: ${error.message}` });
  }
};

// ─── Get Payouts ────────────────────────────────────────────
export const getPayouts = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const cognitoId = req.user!.id;
    const userRole = req.user!.role;
    const { status } = req.query;

    const where: any = {};
    if (userRole !== "admin") {
      where.recipientCognitoId = cognitoId;
    }
    if (status) {
      where.status = status;
    }

    const payouts = await prisma.payout.findMany({
      where,
      include: {
        payment: {
          include: {
            lease: {
              include: { property: { select: { name: true } } },
            },
          },
        },
        booking: {
          include: { property: { select: { name: true } } },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    res.json(payouts);
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching payouts: ${error.message}` });
  }
};

// ─── Trigger Payout Transfer (Admin) ────────────────────────
// Delegates to the shared payout service so a single-row trigger behaves
// exactly like the cron / bulk path: Havyn's own payouts auto-complete with no
// transfer, recipients missing bank details are parked as BlockedNoAccount (not
// hard-Failed), and the failure reason is persisted for the Retry button.
export const triggerPayout = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const result = await triggerPayoutTransfer(Number(req.params.id));

    if (result.success) {
      res.json({ message: "Transfer initiated", reference: result.reference });
      return;
    }

    // Map service outcomes to HTTP status codes.
    const error = result.error || "Payout could not be processed";
    if (error === "Payout not found") {
      res.status(404).json({ message: error });
    } else if (error === "Payout is not Pending") {
      res.status(400).json({ message: "Payout is not in Pending status" });
    } else if (error === "Recipient has no verified payout account") {
      // Parked as BlockedNoAccount; unblocks automatically once they add a bank.
      res.status(409).json({ message: error });
    } else {
      // Upstream transfer rejected (row is now Failed with the reason saved).
      res.status(502).json({ message: `Transfer failed: ${error}` });
    }
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error triggering payout: ${error.message}` });
  }
};

// ─── Get Earnings Summary ───────────────────────────────────
export const getEarningsSummary = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const cognitoId = req.user!.id;

    const payouts = await prisma.payout.findMany({
      where: { recipientCognitoId: cognitoId },
    });

    const total = payouts.reduce((sum, p) => sum + p.amount, 0);
    const completed = payouts
      .filter((p) => p.status === "Completed")
      .reduce((sum, p) => sum + p.amount, 0);
    const pending = payouts
      .filter((p) => p.status === "Pending" || p.status === "Sent")
      .reduce((sum, p) => sum + p.amount, 0);

    res.json({
      totalEarnings: total,
      completedPayouts: completed,
      pendingPayouts: pending,
      payoutCount: payouts.length,
    });
  } catch (error: any) {
    res
      .status(500)
      .json({ message: `Error fetching earnings: ${error.message}` });
  }
};

// ─── Admin: Get All Payouts ────────────────────────────────
export const getAllPayouts = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { status, recipientType, feeType, page = "1", limit = "25", dateFrom, dateTo } = req.query;

    const where: any = {};
    if (status) where.status = status as string;
    if (recipientType) where.recipientType = recipientType as string;
    if (feeType) where.feeType = feeType as string;
    if (dateFrom || dateTo) {
      where.createdAt = {};
      if (dateFrom) where.createdAt.gte = new Date(dateFrom as string);
      if (dateTo) where.createdAt.lte = new Date(dateTo as string);
    }

    const pageNum = Math.max(1, parseInt(page as string, 10));
    const limitNum = Math.min(100, parseInt(limit as string, 10));

    const [payouts, total] = await Promise.all([
      prisma.payout.findMany({
        where,
        include: {
          payment: {
            include: {
              lease: {
                include: {
                  property: { select: { id: true, name: true } },
                  tenant: { select: { name: true, email: true, cognitoId: true } },
                },
              },
            },
          },
          moveInInvoice: {
            include: {
              application: {
                include: {
                  property: { select: { id: true, name: true } },
                  tenant: { select: { name: true, email: true, cognitoId: true } },
                },
              },
            },
          },
          booking: {
            include: {
              property: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
      }),
      prisma.payout.count({ where }),
    ]);

    // Annotate each row with whether its recipient can actually be paid — i.e.
    // has a PayoutAccount carrying a Paystack recipient code (the exact gate
    // triggerPayoutTransfer applies). "havyn" is internal and always payable.
    // This lets the admin queue flag rows that will park as BlockedNoAccount
    // BEFORE a (bulk-)trigger is attempted (block-at-source).
    const recipientIds = Array.from(
      new Set(payouts.filter((p) => p.recipientType !== "havyn").map((p) => p.recipientCognitoId))
    );
    const accounts = recipientIds.length
      ? await prisma.payoutAccount.findMany({
          where: { cognitoId: { in: recipientIds }, paystackRecipientCode: { not: null } },
          select: { cognitoId: true },
        })
      : [];
    const payableSet = new Set(accounts.map((a) => a.cognitoId));
    const payoutsWithAccount = payouts.map((p) => ({
      ...p,
      recipientHasAccount: p.recipientType === "havyn" || payableSet.has(p.recipientCognitoId),
    }));

    // Summary stats
    const summary = await prisma.payout.groupBy({
      by: ["status"],
      _sum: { amount: true },
      _count: true,
    });

    // Shape the summary as a status-keyed object (matching the client's card
    // lookup `summary[status]` and the convention used by getFinancialOverview's
    // payoutsByStatus) rather than an array, and nest pagination so the header
    // count resolves. Returning an array here is what made every card read 0.
    const summaryByStatus: Record<string, { count: number; amount: number }> = {};
    for (const s of summary) {
      summaryByStatus[s.status] = { count: s._count, amount: s._sum.amount || 0 };
    }

    res.json({
      payouts: payoutsWithAccount,
      pagination: {
        total,
        page: pageNum,
        totalPages: Math.ceil(total / limitNum),
      },
      summary: summaryByStatus,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching all payouts: ${error.message}` });
  }
};

// ─── Admin: Retry Failed Payout ────────────────────────────
export const retryPayoutEndpoint = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const result = await retryFailedPayout(Number(id));

    if (!result.success) {
      res.status(400).json({ message: result.error });
      return;
    }

    res.json({ message: "Payout retry initiated", reference: result.reference });
  } catch (error: any) {
    res.status(500).json({ message: `Error retrying payout: ${error.message}` });
  }
};

// ─── Admin: Bulk Trigger Pending Payouts ───────────────────
export const bulkTriggerPayouts = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { payoutIds } = req.body;

    let ids: number[];
    if (payoutIds && Array.isArray(payoutIds)) {
      ids = payoutIds.map(Number);
    } else {
      const pending = await prisma.payout.findMany({
        where: { status: "Pending" },
        select: { id: true },
      });
      ids = pending.map((p) => p.id);
    }

    let succeeded = 0;
    let failed = 0;

    for (const id of ids) {
      const result = await triggerPayoutTransfer(id);
      if (result.success) succeeded++;
      else failed++;
    }

    res.json({ message: `Processed ${ids.length} payouts`, succeeded, failed });
  } catch (error: any) {
    res.status(500).json({ message: `Error bulk triggering payouts: ${error.message}` });
  }
};

// ─── Get Payout Breakdown by Fee Type ─────���────────────────
export const getPayoutBreakdown = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const cognitoId = req.user!.id;
    const { period } = req.query;

    const where: any = { recipientCognitoId: cognitoId };
    if (period === "30d") {
      where.createdAt = { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) };
    } else if (period === "90d") {
      where.createdAt = { gte: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000) };
    }

    const breakdown = await prisma.payout.groupBy({
      by: ["feeType"],
      where,
      _sum: { amount: true },
      _count: true,
    });

    const result = breakdown.reduce(
      (acc, item) => {
        acc[item.feeType] = { amount: item._sum.amount || 0, count: item._count };
        return acc;
      },
      {} as Record<string, { amount: number; count: number }>
    );

    const total = breakdown.reduce((sum, item) => sum + (item._sum.amount || 0), 0);

    res.json({ breakdown: result, total });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching breakdown: ${error.message}` });
  }
};
