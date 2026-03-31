import cron from "node-cron";
import { prisma } from "./prisma";
import { recalculateAllRentScores } from "./rentScore";
import { emitToUser } from "./socket";
import { sendVerificationExpired } from "./email";
import { tripleNotify } from "./notifications";

/**
 * Generates monthly payment records for active leases.
 * Runs on the 1st of every month at 00:05.
 */
async function generateMonthlyPayments() {
  console.log("[CRON] Generating monthly payment records...");
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  try {
    // Find active leases (startDate <= now <= endDate)
    const activeLeases = await prisma.lease.findMany({
      where: {
        startDate: { lte: now },
        endDate: { gte: now },
      },
      include: { property: true, tenant: true },
    });

    let created = 0;

    for (const lease of activeLeases) {
      // Check if a payment already exists for this lease this month
      const existingPayment = await prisma.payment.findFirst({
        where: {
          leaseId: lease.id,
          dueDate: { gte: monthStart, lte: monthEnd },
        },
      });

      if (!existingPayment) {
        await prisma.payment.create({
          data: {
            leaseId: lease.id,
            amountDue: lease.rent,
            amountPaid: 0,
            dueDate: monthStart,
            paymentStatus: "Pending",
          },
        });
        created++;
      }
    }

    console.log(
      `[CRON] Created ${created} payment records for ${activeLeases.length} active leases.`
    );
  } catch (error: any) {
    console.error("[CRON] Error generating payments:", error.message);
  }
}

/**
 * Marks overdue payments and logs a warning.
 * Runs daily at 08:00.
 */
async function markOverduePayments() {
  console.log("[CRON] Checking for overdue payments...");
  const now = new Date();

  try {
    // Find overdue payments before updating so we can notify
    const overduePayments = await prisma.payment.findMany({
      where: {
        dueDate: { lt: now },
        paymentStatus: { in: ["Pending"] },
      },
      include: {
        lease: {
          include: { property: { select: { name: true } } },
        },
      },
    });

    if (overduePayments.length > 0) {
      await prisma.payment.updateMany({
        where: {
          id: { in: overduePayments.map((p) => p.id) },
        },
        data: { paymentStatus: "Overdue" },
      });

      // Notify each tenant
      for (const payment of overduePayments) {
        await tripleNotify({
          userCognitoId: payment.lease.tenantCognitoId,
          userType: "tenant",
          type: "PaymentReminder",
          title: "Payment Overdue",
          message: `Your payment of ₦${payment.amountDue.toLocaleString()} for "${payment.lease.property.name}" is overdue.`,
          metadata: { paymentId: payment.id, amount: payment.amountDue, propertyName: payment.lease.property.name },
          socketEvent: "payment_overdue",
          socketData: { paymentId: payment.id, amount: payment.amountDue, propertyName: payment.lease.property.name },
        }).catch((err) => console.error("[CRON] Notification error:", err.message));
      }
    }

    console.log(`[CRON] Marked ${overduePayments.length} payments as overdue.`);
  } catch (error: any) {
    console.error("[CRON] Error marking overdue payments:", error.message);
  }
}

/**
 * Marks expired subscriptions and resets monthly featured listings.
 * Runs daily at 01:00.
 */
async function checkSubscriptionExpiry() {
  console.log("[CRON] Checking subscription expiry...");
  const now = new Date();

  try {
    const result = await prisma.subscription.updateMany({
      where: {
        status: "Active",
        plan: { not: "Free" },
        endDate: { lt: now },
      },
      data: { status: "Expired" },
    });

    if (result.count > 0) {
      console.log(`[CRON] Expired ${result.count} subscriptions.`);
    }

    // Reset monthly featured listings on 1st of month
    if (now.getDate() === 1) {
      await prisma.subscription.updateMany({
        where: { status: "Active" },
        data: { featuredListingsUsed: 0 },
      });
      console.log("[CRON] Reset featured listings usage for all active subscriptions.");
    }
  } catch (error: any) {
    console.error("[CRON] Subscription expiry check error:", error.message);
  }
}

/**
 * Recalculates RentScore for all tenants.
 * Runs daily at 02:00.
 */
async function updateRentScores() {
  console.log("[CRON] Recalculating tenant RentScores...");
  try {
    const updated = await recalculateAllRentScores();
    console.log(`[CRON] Updated RentScore for ${updated} tenants.`);
  } catch (error: any) {
    console.error("[CRON] Error recalculating RentScores:", error.message);
  }
}

/**
 * Checks for expired verifications and marks them for re-verification.
 * Runs daily at 03:00. Expiry period configurable via VERIFICATION_EXPIRY_MONTHS (default: 12).
 */
async function checkVerificationExpiry() {
  console.log("[CRON] Checking verification expiry...");
  const expiryMonths = parseInt(process.env.VERIFICATION_EXPIRY_MONTHS || "12", 10);
  const cutoffDate = new Date();
  cutoffDate.setMonth(cutoffDate.getMonth() - expiryMonths);

  try {
    // Find verified users whose verifiedAt is older than the cutoff
    const expiredTenants = await prisma.tenant.findMany({
      where: {
        isVerified: true,
        verifiedAt: { lt: cutoffDate },
      },
    });

    const expiredManagers = await prisma.manager.findMany({
      where: {
        isVerified: true,
        verifiedAt: { lt: cutoffDate },
      },
    });

    for (const tenant of expiredTenants) {
      await prisma.tenant.update({
        where: { cognitoId: tenant.cognitoId },
        data: {
          isVerified: false,
          verificationStatus: "expired",
          verificationAttempts: 0,
        },
      });
      emitToUser(tenant.cognitoId, "verification_update", { status: "expired", userType: "tenant" });
      sendVerificationExpired({ email: tenant.email, name: tenant.name, userType: "tenant" })
        .catch((err) => console.error("[CRON] Email error:", err.message));
    }

    for (const manager of expiredManagers) {
      await prisma.manager.update({
        where: { cognitoId: manager.cognitoId },
        data: {
          isVerified: false,
          verificationStatus: "expired",
          verificationAttempts: 0,
        },
      });
      emitToUser(manager.cognitoId, "verification_update", { status: "expired", userType: "manager" });
      sendVerificationExpired({ email: manager.email, name: manager.name, userType: "manager" })
        .catch((err) => console.error("[CRON] Email error:", err.message));
    }

    const total = expiredTenants.length + expiredManagers.length;
    if (total > 0) {
      console.log(`[CRON] Expired verification for ${total} users.`);
    }
  } catch (error: any) {
    console.error("[CRON] Verification expiry check error:", error.message);
  }
}

export function startCronJobs() {
  // 1st of every month at 00:05
  cron.schedule("5 0 1 * *", generateMonthlyPayments);

  // Daily at 08:00
  cron.schedule("0 8 * * *", markOverduePayments);

  // Daily at 01:00
  cron.schedule("0 1 * * *", checkSubscriptionExpiry);

  // Daily at 02:00
  cron.schedule("0 2 * * *", updateRentScores);

  // Daily at 03:00
  cron.schedule("0 3 * * *", checkVerificationExpiry);

  console.log("[CRON] Scheduled automation jobs.");
}
