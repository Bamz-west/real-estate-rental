import { Request, Response } from "express";
import { LandlordPlan } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { LANDLORD_SUBSCRIPTION_TIERS } from "../lib/landlordSubscriptionTiers";
import { recordSubscriptionRevenue } from "../lib/revenueLedger";
import {
  initializeTransaction,
  verifyTransaction,
  getPaystackCustomer,
  createPaystackCustomer,
  disablePaystackSubscription,
  getPaystackSubscription,
} from "../lib/paystack";
import crypto from "crypto";

function generateReference(): string {
  return `LSUB-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
}

/**
 * GET /landlord-subscriptions/plans — Public
 */
export const getLandlordPlans = async (_req: Request, res: Response): Promise<void> => {
  const plans = Object.entries(LANDLORD_SUBSCRIPTION_TIERS).map(([name, config]) => ({
    name,
    ...config,
    paystackPlanCode: undefined,
  }));
  res.json(plans);
};

/**
 * GET /landlord-subscriptions/my — Auth (landlord)
 */
export const getMyLandlordSubscription = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;

    const subscription = await prisma.landlordSubscription.findFirst({
      where: { landlordCognitoId: cognitoId, status: { in: ["Active", "CancelPending"] } },
      orderBy: { startDate: "desc" },
    });

    if (!subscription) {
      res.json({
        plan: "Basic",
        status: "Active",
        startDate: new Date().toISOString(),
        endDate: null,
        featuredListingsUsed: 0,
        tierConfig: LANDLORD_SUBSCRIPTION_TIERS.Basic,
      });
      return;
    }

    res.json({
      ...subscription,
      tierConfig: LANDLORD_SUBSCRIPTION_TIERS[subscription.plan],
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching subscription: ${error.message}` });
  }
};

/**
 * POST /landlord-subscriptions/subscribe — Auth (landlord)
 * Body: { plan: "Professional" | "Portfolio" }
 */
export const landlordSubscribe = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const { plan } = req.body as { plan: LandlordPlan };

    if (!plan || !LANDLORD_SUBSCRIPTION_TIERS[plan]) {
      res.status(400).json({ message: "Invalid plan" });
      return;
    }

    if (plan === "Basic") {
      res.status(400).json({ message: "You are already on the Basic plan. No payment required." });
      return;
    }

    const tierConfig = LANDLORD_SUBSCRIPTION_TIERS[plan];

    const existing = await prisma.landlordSubscription.findFirst({
      where: { landlordCognitoId: cognitoId, status: "Active", plan },
    });

    if (existing) {
      res.status(400).json({ message: `You are already subscribed to the ${plan} plan.` });
      return;
    }

    const landlord = await prisma.landlord.findUnique({
      where: { cognitoId },
    });

    if (!landlord) {
      res.status(404).json({ message: "Landlord not found" });
      return;
    }

    // Ensure Paystack customer exists
    let customerCode: string;
    try {
      const existing = await getPaystackCustomer(landlord.email);
      customerCode = existing.data.customer_code;
    } catch {
      const created = await createPaystackCustomer({
        email: landlord.email,
        first_name: landlord.name.split(" ")[0],
        last_name: landlord.name.split(" ").slice(1).join(" ") || undefined,
      });
      customerCode = created.data.customer_code;
    }

    const reference = generateReference();
    const callbackUrl = `${process.env.CLIENT_URL}/landlords/subscription?status=success&plan=${plan}&reference=${reference}`;

    const paystackResponse = await initializeTransaction({
      email: landlord.email,
      amount: tierConfig.priceNaira,
      reference,
      callback_url: callbackUrl,
      metadata: {
        type: "landlord_subscription",
        plan,
        landlordCognitoId: cognitoId,
        customerCode,
        ...(tierConfig.paystackPlanCode && { plan_code: tierConfig.paystackPlanCode }),
      },
    });

    const now = new Date();
    const endDate = new Date(now);
    endDate.setDate(endDate.getDate() + 30);

    // Cancel any existing active paid subscription
    await prisma.landlordSubscription.updateMany({
      where: {
        landlordCognitoId: cognitoId,
        status: "Active",
        plan: { not: "Basic" },
      },
      data: { status: "Cancelled" },
    });

    await prisma.landlordSubscription.create({
      data: {
        landlordCognitoId: cognitoId!,
        plan,
        status: "Pending",
        paystackCustomerCode: customerCode,
        paystackPlanCode: tierConfig.paystackPlanCode,
        startDate: now,
        endDate,
      },
    });

    res.json({
      authorization_url: paystackResponse.data.authorization_url,
      reference: paystackResponse.data.reference,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error subscribing: ${error.message}` });
  }
};

/**
 * GET /landlord-subscriptions/verify — Auth (landlord)
 */
export const verifyLandlordSubscription = async (req: Request, res: Response): Promise<void> => {
  try {
    const { reference } = req.query;
    if (!reference || typeof reference !== "string") {
      res.status(400).json({ message: "Missing reference parameter" });
      return;
    }

    const cognitoId = req.user?.id;
    if (!cognitoId) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const verification = await verifyTransaction(reference);
    if (verification.data.status !== "success") {
      res.status(400).json({ message: "Payment not successful" });
      return;
    }

    const pendingSub = await prisma.landlordSubscription.findFirst({
      where: { landlordCognitoId: cognitoId, status: "Pending" },
      orderBy: { createdAt: "desc" },
    });

    if (!pendingSub) {
      res.status(404).json({ message: "No pending subscription found" });
      return;
    }

    const subCode = (verification.data as any).subscription_code;
    const updated = await prisma.landlordSubscription.update({
      where: { id: pendingSub.id },
      data: {
        status: "Active",
        ...(subCode && { paystackSubCode: subCode }),
      },
    });

    await recordSubscriptionRevenue({
      amountNaira: LANDLORD_SUBSCRIPTION_TIERS[pendingSub.plan]?.priceNaira ?? 0,
      counterpartyType: "landlord",
      counterpartyId: cognitoId,
      plan: pendingSub.plan,
      paystackReference: reference,
    });

    res.json({ message: "Subscription activated", subscription: updated });
  } catch (error: any) {
    res.status(500).json({ message: `Error verifying subscription: ${error.message}` });
  }
};

/**
 * POST /landlord-subscriptions/cancel — Auth (landlord)
 */
export const cancelLandlordSubscription = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;

    const subscription = await prisma.landlordSubscription.findFirst({
      where: {
        landlordCognitoId: cognitoId,
        status: "Active",
        plan: { not: "Basic" },
      },
      orderBy: { startDate: "desc" },
    });

    if (!subscription) {
      res.status(400).json({ message: "No active paid subscription to cancel." });
      return;
    }

    if (subscription.paystackSubCode) {
      try {
        const subDetails = await getPaystackSubscription(subscription.paystackSubCode);
        await disablePaystackSubscription({
          code: subscription.paystackSubCode,
          token: subDetails.data.email_token,
        });
      } catch (err: any) {
        console.error("Paystack disable error:", err.message);
      }
    }

    await prisma.landlordSubscription.update({
      where: { id: subscription.id },
      data: { status: "CancelPending" },
    });

    const expiryDate = new Date(subscription.endDate).toLocaleDateString("en-NG", { day: "numeric", month: "long", year: "numeric" });
    res.json({ message: `Subscription will not renew. You'll keep your ${subscription.plan} benefits until ${expiryDate}.` });
  } catch (error: any) {
    res.status(500).json({ message: `Error cancelling subscription: ${error.message}` });
  }
};

/**
 * PUT /landlord-subscriptions/admin/:landlordCognitoId — Auth (admin)
 */
export const adminUpdateLandlordSubscription = async (req: Request, res: Response): Promise<void> => {
  try {
    const { landlordCognitoId } = req.params;
    const { plan, status } = req.body as { plan: LandlordPlan; status: string };

    if (!plan || !LANDLORD_SUBSCRIPTION_TIERS[plan]) {
      res.status(400).json({ message: "Invalid plan" });
      return;
    }

    await prisma.landlordSubscription.updateMany({
      where: { landlordCognitoId, status: "Active" },
      data: { status: "Cancelled" },
    });

    const now = new Date();
    const endDate = new Date(now);
    endDate.setDate(endDate.getDate() + 30);

    const subscription = await prisma.landlordSubscription.create({
      data: {
        landlordCognitoId,
        plan,
        status: (status as any) || "Active",
        startDate: now,
        endDate,
      },
    });

    res.json(subscription);
  } catch (error: any) {
    res.status(500).json({ message: `Error updating subscription: ${error.message}` });
  }
};

/**
 * GET /landlord-subscriptions/admin/analytics — Auth (admin)
 */
export const getLandlordSubscriptionAnalytics = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [basic, professional, portfolio] = await Promise.all([
      prisma.landlordSubscription.count({ where: { plan: "Basic", status: "Active" } }),
      prisma.landlordSubscription.count({ where: { plan: "Professional", status: "Active" } }),
      prisma.landlordSubscription.count({ where: { plan: "Portfolio", status: "Active" } }),
    ]);

    const totalLandlords = await prisma.landlord.count();
    const landlordMrr = (professional * 10000) + (portfolio * 30000);

    const recentSubscriptions = await prisma.landlordSubscription.findMany({
      where: { plan: { not: "Basic" } },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        landlord: { select: { name: true, email: true, cognitoId: true } },
      },
    });

    res.json({
      tiers: { basic, professional, portfolio },
      totalLandlords,
      paidSubscribers: professional + portfolio,
      mrr: landlordMrr,
      recentSubscriptions,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching analytics: ${error.message}` });
  }
};
