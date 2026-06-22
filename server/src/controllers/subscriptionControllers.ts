import { Request, Response } from "express";
import { SubscriptionPlan } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { SUBSCRIPTION_TIERS } from "../lib/subscriptionTiers";
import { LANDLORD_SUBSCRIPTION_TIERS } from "../lib/landlordSubscriptionTiers";
import { recordSubscriptionRevenue } from "../lib/revenueLedger";
import {
  initializeTransaction,
  verifyTransaction,
  validateWebhookSignature,
  getPaystackCustomer,
  createPaystackCustomer,
  disablePaystackSubscription,
  getPaystackSubscription,
} from "../lib/paystack";
import crypto from "crypto";

function generateReference(): string {
  return `SUB-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
}

/**
 * GET /subscriptions/plans — Public
 * Returns tier configuration for the pricing page.
 */
export const getPlans = async (_req: Request, res: Response): Promise<void> => {
  const plans = Object.entries(SUBSCRIPTION_TIERS).map(([name, config]) => ({
    name,
    ...config,
    paystackPlanCode: undefined, // Don't expose plan codes to client
  }));
  res.json(plans);
};

/**
 * GET /subscriptions/my — Auth (manager)
 * Returns the manager's active subscription.
 */
export const getMySubscription = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;

    // Prefer the most recent *paid* entitled subscription. A stale Free row
    // ordered ahead of a real Pro row would otherwise downgrade the manager's
    // whole UI (analytics gate, badges) even though they're paying.
    const entitledSubs = await prisma.subscription.findMany({
      where: { managerCognitoId: cognitoId, status: { in: ["Active", "CancelPending"] } },
      orderBy: { startDate: "desc" },
    });
    const subscription = entitledSubs.find((s) => s.plan !== "Free") ?? entitledSubs[0];

    if (!subscription) {
      // Synthesize a Free tier response
      res.json({
        plan: "Free",
        status: "Active",
        startDate: new Date().toISOString(),
        endDate: null,
        featuredListingsUsed: 0,
        tierConfig: SUBSCRIPTION_TIERS.Free,
      });
      return;
    }

    res.json({
      ...subscription,
      tierConfig: SUBSCRIPTION_TIERS[subscription.plan],
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching subscription: ${error.message}` });
  }
};

/**
 * POST /subscriptions/subscribe — Auth (manager)
 * Body: { plan: "Pro" | "Agency" | "Enterprise" }
 * Initiates a Paystack transaction for the subscription.
 */
export const subscribe = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;
    const { plan } = req.body as { plan: SubscriptionPlan };

    if (!plan || !SUBSCRIPTION_TIERS[plan]) {
      res.status(400).json({ message: "Invalid plan" });
      return;
    }

    if (plan === "Free") {
      res.status(400).json({ message: "You are already on the Free plan. No payment required." });
      return;
    }

    const tierConfig = SUBSCRIPTION_TIERS[plan];

    // Check if already on this plan
    const existing = await prisma.subscription.findFirst({
      where: { managerCognitoId: cognitoId, status: "Active", plan },
    });

    if (existing) {
      res.status(400).json({ message: `You are already subscribed to the ${plan} plan.` });
      return;
    }

    // Get manager email
    const manager = await prisma.manager.findUnique({
      where: { cognitoId },
    });

    if (!manager) {
      res.status(404).json({ message: "Manager not found" });
      return;
    }

    // Ensure Paystack customer exists
    let customerCode: string;
    try {
      const existing = await getPaystackCustomer(manager.email);
      customerCode = existing.data.customer_code;
    } catch {
      const created = await createPaystackCustomer({
        email: manager.email,
        first_name: manager.name.split(" ")[0],
        last_name: manager.name.split(" ").slice(1).join(" ") || undefined,
      });
      customerCode = created.data.customer_code;
    }

    const reference = generateReference();
    const callbackUrl = `${process.env.CLIENT_URL}/managers/subscription?status=success&plan=${plan}&reference=${reference}`;

    // If a Paystack plan code exists, use subscription flow
    // Otherwise, use a one-time transaction that we manually track
    const paystackResponse = await initializeTransaction({
      email: manager.email,
      amount: tierConfig.priceNaira,
      reference,
      callback_url: callbackUrl,
      metadata: {
        type: "subscription",
        plan,
        managerCognitoId: cognitoId,
        customerCode,
        ...(tierConfig.paystackPlanCode && { plan_code: tierConfig.paystackPlanCode }),
      },
    });

    // Create subscription record (pending until webhook/verify confirms)
    const now = new Date();
    const endDate = new Date(now);
    endDate.setDate(endDate.getDate() + 30);

    // Cancel any existing active paid subscription
    await prisma.subscription.updateMany({
      where: {
        managerCognitoId: cognitoId,
        status: "Active",
        plan: { not: "Free" },
      },
      data: { status: "Cancelled" },
    });

    await prisma.subscription.create({
      data: {
        managerCognitoId: cognitoId!,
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
 * GET /subscriptions/verify — Auth (manager)
 * Verifies Paystack payment and activates the pending subscription.
 */
export const verifySubscription = async (req: Request, res: Response): Promise<void> => {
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

    // Verify with Paystack
    const verification = await verifyTransaction(reference);
    if (verification.data.status !== "success") {
      res.status(400).json({ message: "Payment not successful" });
      return;
    }

    // Find and activate the pending subscription
    const pendingSub = await prisma.subscription.findFirst({
      where: { managerCognitoId: cognitoId, status: "Pending" },
      orderBy: { createdAt: "desc" },
    });

    if (!pendingSub) {
      res.status(404).json({ message: "No pending subscription found" });
      return;
    }

    const subCode = (verification.data as any).subscription_code;
    const updated = await prisma.subscription.update({
      where: { id: pendingSub.id },
      data: {
        status: "Active",
        ...(subCode && { paystackSubCode: subCode }),
      },
    });

    await recordSubscriptionRevenue({
      amountNaira: SUBSCRIPTION_TIERS[pendingSub.plan]?.priceNaira ?? 0,
      counterpartyType: "manager",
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
 * POST /subscriptions/cancel — Auth (manager)
 * Cancels the manager's active subscription.
 */
export const cancelSubscription = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;

    const subscription = await prisma.subscription.findFirst({
      where: {
        managerCognitoId: cognitoId,
        status: "Active",
        plan: { not: "Free" },
      },
      orderBy: { startDate: "desc" },
    });

    if (!subscription) {
      res.status(400).json({ message: "No active paid subscription to cancel." });
      return;
    }

    // If there's a Paystack subscription, disable it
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

    await prisma.subscription.update({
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
 * POST /subscriptions/webhook — Signature-verified
 * Handles Paystack subscription lifecycle events.
 *
 * SECURITY (audit H-2): the route is mounted in index.ts with express.raw()
 * BEFORE the global JSON parser so req.body is the exact bytes Paystack signed.
 * HMAC-ing a re-serialized JSON.stringify(req.body) is NOT byte-identical to
 * the wire payload (key order / whitespace / unicode escaping differ), which
 * makes signature verification unreliable. We verify against the raw buffer,
 * then JSON.parse it ourselves.
 */
export const subscriptionWebhook = async (req: Request, res: Response): Promise<void> => {
  try {
    const signature = req.headers["x-paystack-signature"] as string | undefined;

    // Raw body required for trustworthy HMAC verification.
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

    const metadata = event.data?.metadata;

    // ─── Manager subscription events ───
    if (metadata?.type === "subscription") {
      const managerCognitoId = metadata?.managerCognitoId;

      if (event.event === "charge.success" && managerCognitoId) {
        const pendingSub = await prisma.subscription.findFirst({
          where: { managerCognitoId, status: "Pending" },
          orderBy: { createdAt: "desc" },
        });

        if (pendingSub) {
          await prisma.subscription.update({
            where: { id: pendingSub.id },
            data: {
              status: "Active",
              ...(event.data.subscription_code && {
                paystackSubCode: event.data.subscription_code,
              }),
            },
          });
          await recordSubscriptionRevenue({
            amountNaira: SUBSCRIPTION_TIERS[pendingSub.plan]?.priceNaira ?? 0,
            counterpartyType: "manager",
            counterpartyId: managerCognitoId,
            plan: pendingSub.plan,
            paystackReference: event.data.reference,
          });
        } else {
          const subscription = await prisma.subscription.findFirst({
            where: { managerCognitoId, status: "Active", plan: { not: "Free" } },
            orderBy: { startDate: "desc" },
          });

          if (subscription) {
            const newEndDate = new Date(subscription.endDate);
            newEndDate.setDate(newEndDate.getDate() + 30);

            await prisma.subscription.update({
              where: { id: subscription.id },
              data: {
                endDate: newEndDate,
                featuredListingsUsed: 0,
                ...(event.data.subscription_code && {
                  paystackSubCode: event.data.subscription_code,
                }),
              },
            });
            await recordSubscriptionRevenue({
              amountNaira: SUBSCRIPTION_TIERS[subscription.plan]?.priceNaira ?? 0,
              counterpartyType: "manager",
              counterpartyId: managerCognitoId,
              plan: subscription.plan,
              paystackReference: event.data.reference,
            });
          }
        }
      }

      if (event.event === "subscription.disable" && managerCognitoId) {
        await prisma.subscription.updateMany({
          where: { managerCognitoId, status: "Active", plan: { not: "Free" } },
          data: { status: "Cancelled" },
        });
      }

      if (event.event === "invoice.payment_failed" && managerCognitoId) {
        await prisma.subscription.updateMany({
          where: { managerCognitoId, status: "Active", plan: { not: "Free" } },
          data: { status: "PastDue" },
        });
      }

    // ─── Landlord subscription events ───
    } else if (metadata?.type === "landlord_subscription") {
      const landlordCognitoId = metadata?.landlordCognitoId;

      if (event.event === "charge.success" && landlordCognitoId) {
        const pendingSub = await prisma.landlordSubscription.findFirst({
          where: { landlordCognitoId, status: "Pending" },
          orderBy: { createdAt: "desc" },
        });

        if (pendingSub) {
          await prisma.landlordSubscription.update({
            where: { id: pendingSub.id },
            data: {
              status: "Active",
              ...(event.data.subscription_code && {
                paystackSubCode: event.data.subscription_code,
              }),
            },
          });
          await recordSubscriptionRevenue({
            amountNaira: LANDLORD_SUBSCRIPTION_TIERS[pendingSub.plan]?.priceNaira ?? 0,
            counterpartyType: "landlord",
            counterpartyId: landlordCognitoId,
            plan: pendingSub.plan,
            paystackReference: event.data.reference,
          });
        } else {
          const subscription = await prisma.landlordSubscription.findFirst({
            where: { landlordCognitoId, status: "Active", plan: { not: "Basic" } },
            orderBy: { startDate: "desc" },
          });

          if (subscription) {
            const newEndDate = new Date(subscription.endDate);
            newEndDate.setDate(newEndDate.getDate() + 30);

            await prisma.landlordSubscription.update({
              where: { id: subscription.id },
              data: {
                endDate: newEndDate,
                featuredListingsUsed: 0,
                ...(event.data.subscription_code && {
                  paystackSubCode: event.data.subscription_code,
                }),
              },
            });
            await recordSubscriptionRevenue({
              amountNaira: LANDLORD_SUBSCRIPTION_TIERS[subscription.plan]?.priceNaira ?? 0,
              counterpartyType: "landlord",
              counterpartyId: landlordCognitoId,
              plan: subscription.plan,
              paystackReference: event.data.reference,
            });
          }
        }
      }

      if (event.event === "subscription.disable" && landlordCognitoId) {
        await prisma.landlordSubscription.updateMany({
          where: { landlordCognitoId, status: "Active", plan: { not: "Basic" } },
          data: { status: "Cancelled" },
        });
      }

      if (event.event === "invoice.payment_failed" && landlordCognitoId) {
        await prisma.landlordSubscription.updateMany({
          where: { landlordCognitoId, status: "Active", plan: { not: "Basic" } },
          data: { status: "PastDue" },
        });
      }
    } else {
      res.sendStatus(200);
      return;
    }

    res.sendStatus(200);
  } catch {
    res.sendStatus(200);
  }
};

/**
 * PUT /subscriptions/admin/:managerCognitoId — Auth (admin)
 * Override a manager's subscription.
 */
export const adminUpdateSubscription = async (req: Request, res: Response): Promise<void> => {
  try {
    const { managerCognitoId } = req.params;
    const { plan, status } = req.body as { plan: SubscriptionPlan; status: string };

    if (!plan || !SUBSCRIPTION_TIERS[plan]) {
      res.status(400).json({ message: "Invalid plan" });
      return;
    }

    // Cancel existing active subscriptions
    await prisma.subscription.updateMany({
      where: { managerCognitoId, status: "Active" },
      data: { status: "Cancelled" },
    });

    const now = new Date();
    const endDate = new Date(now);
    endDate.setDate(endDate.getDate() + 30);

    const subscription = await prisma.subscription.create({
      data: {
        managerCognitoId,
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
 * GET /subscriptions/admin/analytics — Auth (admin)
 * Subscription analytics overview.
 */
export const getSubscriptionAnalytics = async (_req: Request, res: Response): Promise<void> => {
  try {
    const [free, pro, agency, enterprise, landlordBasic, landlordPro, landlordPortfolio] = await Promise.all([
      prisma.subscription.count({ where: { plan: "Free", status: "Active" } }),
      prisma.subscription.count({ where: { plan: "Pro", status: "Active" } }),
      prisma.subscription.count({ where: { plan: "Agency", status: "Active" } }),
      prisma.subscription.count({ where: { plan: "Enterprise", status: "Active" } }),
      prisma.landlordSubscription.count({ where: { plan: "Basic", status: "Active" } }),
      prisma.landlordSubscription.count({ where: { plan: "Professional", status: "Active" } }),
      prisma.landlordSubscription.count({ where: { plan: "Portfolio", status: "Active" } }),
    ]);

    const totalManagers = await prisma.manager.count();
    const totalLandlords = await prisma.landlord.count();
    const agentMrr = (pro * 20000) + (agency * 50000) + (enterprise * 100000);
    const landlordMrr = (landlordPro * 10000) + (landlordPortfolio * 30000);

    const recentSubscriptions = await prisma.subscription.findMany({
      where: { plan: { not: "Free" } },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        manager: { select: { name: true, email: true, cognitoId: true } },
      },
    });

    res.json({
      tiers: { free, pro, agency, enterprise },
      totalManagers,
      paidSubscribers: pro + agency + enterprise,
      mrr: agentMrr,
      recentSubscriptions,
      landlordTiers: { basic: landlordBasic, professional: landlordPro, portfolio: landlordPortfolio },
      totalLandlords,
      paidLandlordSubscribers: landlordPro + landlordPortfolio,
      landlordMrr,
      totalMrr: agentMrr + landlordMrr,
    });
  } catch (error: any) {
    res.status(500).json({ message: `Error fetching analytics: ${error.message}` });
  }
};
