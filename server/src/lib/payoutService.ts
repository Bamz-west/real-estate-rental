import crypto from "crypto";
import { prisma } from "./prisma";
import { initiateTransfer } from "./paystack";

const HAVYN_PLATFORM_ID = "HAVYN_PLATFORM";
const DEFAULT_HAVYN_PCT = 3.0;
const DEFAULT_AGENT_PCT = 10.0;
const DEFAULT_LANDLORD_PCT = 87.0;
const MAX_RETRY_COUNT = 3;

interface SplitConfig {
  havynPercentage: number;
  agentPercentage: number;
  landlordPercentage: number;
}

async function getPropertySplit(propertyId: number): Promise<SplitConfig> {
  const split = await prisma.paymentSplit.findUnique({ where: { propertyId } });
  return {
    havynPercentage: split?.havynPercentage ?? DEFAULT_HAVYN_PCT,
    agentPercentage: split?.agentPercentage ?? DEFAULT_AGENT_PCT,
    landlordPercentage: split?.landlordPercentage ?? DEFAULT_LANDLORD_PCT,
  };
}

export async function createPayoutsForRentPayment(paymentId: number): Promise<void> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      lease: {
        include: {
          property: { select: { id: true, managerCognitoId: true, landlordCognitoId: true } },
        },
      },
    },
  });

  if (!payment?.lease) return;

  const existing = await prisma.payout.findFirst({ where: { paymentId } });
  if (existing) return;

  const property = payment.lease.property;
  const split = await getPropertySplit(property.id);
  const amount = payment.amountPaid;

  const payouts: Array<{
    paymentId: number;
    recipientCognitoId: string;
    recipientType: string;
    amount: number;
    feeType: string;
  }> = [];

  payouts.push({
    paymentId,
    recipientCognitoId: HAVYN_PLATFORM_ID,
    recipientType: "havyn",
    amount: Math.round(amount * (split.havynPercentage / 100) * 100) / 100,
    feeType: "rent",
  });

  payouts.push({
    paymentId,
    recipientCognitoId: property.managerCognitoId,
    recipientType: "agent",
    amount: Math.round(amount * (split.agentPercentage / 100) * 100) / 100,
    feeType: "rent",
  });

  if (property.landlordCognitoId && property.landlordCognitoId !== property.managerCognitoId) {
    payouts.push({
      paymentId,
      recipientCognitoId: property.landlordCognitoId,
      recipientType: "landlord",
      amount: Math.round(amount * (split.landlordPercentage / 100) * 100) / 100,
      feeType: "rent",
    });
  } else {
    const agentPayout = payouts.find((p) => p.recipientType === "agent");
    if (agentPayout) {
      agentPayout.amount += Math.round(amount * (split.landlordPercentage / 100) * 100) / 100;
    }
  }

  await prisma.payout.createMany({ data: payouts });
  console.log(`[PAYOUT] Created ${payouts.length} payouts for payment #${paymentId}`);
}

export async function createPayoutsForMoveInPayment(invoiceId: number): Promise<void> {
  const invoice = await prisma.moveInInvoice.findUnique({
    where: { id: invoiceId },
    include: {
      application: {
        include: {
          property: { select: { id: true, managerCognitoId: true, landlordCognitoId: true } },
        },
      },
    },
  });

  if (!invoice?.application) return;

  const existing = await prisma.payout.findFirst({ where: { moveInInvoiceId: invoiceId } });
  if (existing) return;

  const property = invoice.application.property;
  const split = await getPropertySplit(property.id);
  const managerCognitoId = property.managerCognitoId;
  const landlordCognitoId = property.landlordCognitoId;
  const isSelfManaging = !landlordCognitoId || landlordCognitoId === managerCognitoId;

  const payouts: Array<{
    moveInInvoiceId: number;
    recipientCognitoId: string;
    recipientType: string;
    amount: number;
    feeType: string;
  }> = [];

  // Rent portion — split like regular rent
  if (invoice.rentAmount > 0) {
    const rent = invoice.rentAmount;
    payouts.push({
      moveInInvoiceId: invoiceId,
      recipientCognitoId: HAVYN_PLATFORM_ID,
      recipientType: "havyn",
      amount: Math.round(rent * (split.havynPercentage / 100) * 100) / 100,
      feeType: "rent",
    });
    payouts.push({
      moveInInvoiceId: invoiceId,
      recipientCognitoId: managerCognitoId,
      recipientType: "agent",
      amount: Math.round(rent * (split.agentPercentage / 100) * 100) / 100,
      feeType: "rent",
    });
    if (!isSelfManaging) {
      payouts.push({
        moveInInvoiceId: invoiceId,
        recipientCognitoId: landlordCognitoId!,
        recipientType: "landlord",
        amount: Math.round(rent * (split.landlordPercentage / 100) * 100) / 100,
        feeType: "rent",
      });
    } else {
      const agentRent = payouts.find((p) => p.recipientType === "agent" && p.feeType === "rent");
      if (agentRent) {
        agentRent.amount += Math.round(rent * (split.landlordPercentage / 100) * 100) / 100;
      }
    }
  }

  // Agency fee — 97% to agent, 3% to Havyn
  if (invoice.agencyFee && invoice.agencyFee > 0) {
    payouts.push({
      moveInInvoiceId: invoiceId,
      recipientCognitoId: HAVYN_PLATFORM_ID,
      recipientType: "havyn",
      amount: Math.round(invoice.agencyFee * 0.03 * 100) / 100,
      feeType: "agency",
    });
    payouts.push({
      moveInInvoiceId: invoiceId,
      recipientCognitoId: managerCognitoId,
      recipientType: "agent",
      amount: Math.round(invoice.agencyFee * 0.97 * 100) / 100,
      feeType: "agency",
    });
  }

  // Legal fee — 97% to landlord (or agent if self-managing), 3% to Havyn
  if (invoice.legalFee && invoice.legalFee > 0) {
    payouts.push({
      moveInInvoiceId: invoiceId,
      recipientCognitoId: HAVYN_PLATFORM_ID,
      recipientType: "havyn",
      amount: Math.round(invoice.legalFee * 0.03 * 100) / 100,
      feeType: "legal",
    });
    payouts.push({
      moveInInvoiceId: invoiceId,
      recipientCognitoId: isSelfManaging ? managerCognitoId : landlordCognitoId!,
      recipientType: isSelfManaging ? "agent" : "landlord",
      amount: Math.round(invoice.legalFee * 0.97 * 100) / 100,
      feeType: "legal",
    });
  }

  // Service fee — 97% to landlord (or agent if self-managing), 3% to Havyn
  if (invoice.serviceFee && invoice.serviceFee > 0) {
    payouts.push({
      moveInInvoiceId: invoiceId,
      recipientCognitoId: HAVYN_PLATFORM_ID,
      recipientType: "havyn",
      amount: Math.round(invoice.serviceFee * 0.03 * 100) / 100,
      feeType: "service",
    });
    payouts.push({
      moveInInvoiceId: invoiceId,
      recipientCognitoId: isSelfManaging ? managerCognitoId : landlordCognitoId!,
      recipientType: isSelfManaging ? "agent" : "landlord",
      amount: Math.round(invoice.serviceFee * 0.97 * 100) / 100,
      feeType: "service",
    });
  }

  // Security deposit — NO payouts, stays in EscrowHold

  if (payouts.length > 0) {
    await prisma.payout.createMany({ data: payouts });
    console.log(`[PAYOUT] Created ${payouts.length} payouts for move-in invoice #${invoiceId}`);
  }
}

export async function triggerPayoutTransfer(payoutId: number): Promise<{
  success: boolean;
  reference?: string;
  error?: string;
}> {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId } });
  if (!payout) return { success: false, error: "Payout not found" };
  if (payout.status !== "Pending") return { success: false, error: "Payout is not Pending" };

  if (payout.recipientType === "havyn") {
    await prisma.payout.update({
      where: { id: payoutId },
      data: { status: "Completed", lastAttemptAt: new Date() },
    });
    return { success: true };
  }

  const account = await prisma.payoutAccount.findFirst({
    where: { cognitoId: payout.recipientCognitoId },
  });

  if (!account?.paystackRecipientCode) {
    return { success: false, error: "Recipient has no verified payout account" };
  }

  const ref = `PYT-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;

  try {
    await initiateTransfer({
      amount: Math.round(payout.amount * 100),
      recipient: account.paystackRecipientCode,
      reason: `${payout.feeType} payout`,
      reference: ref,
    });

    await prisma.payout.update({
      where: { id: payoutId },
      data: { status: "Sent", paystackTransferRef: ref, lastAttemptAt: new Date() },
    });

    return { success: true, reference: ref };
  } catch (err: any) {
    await prisma.payout.update({
      where: { id: payoutId },
      data: { status: "Failed", failureReason: err.message, lastAttemptAt: new Date() },
    });
    return { success: false, error: err.message };
  }
}

export async function retryFailedPayout(payoutId: number): Promise<{
  success: boolean;
  reference?: string;
  error?: string;
}> {
  const payout = await prisma.payout.findUnique({ where: { id: payoutId } });
  if (!payout) return { success: false, error: "Payout not found" };
  if (payout.status !== "Failed") return { success: false, error: "Payout is not in Failed status" };
  if (payout.retryCount >= MAX_RETRY_COUNT) return { success: false, error: "Max retries exceeded" };

  await prisma.payout.update({
    where: { id: payoutId },
    data: { retryCount: payout.retryCount + 1, status: "Pending" },
  });

  return triggerPayoutTransfer(payoutId);
}
