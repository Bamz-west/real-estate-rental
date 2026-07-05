import cron from "node-cron";
import { prisma } from "./prisma";
import { recalculateAllRentScores } from "./rentScore";
import { emitToUser } from "./socket";
import { sendVerificationExpired, sendSlaWarning, sendPaymentOverdueNotice } from "./email";
import { tripleNotify } from "./notifications";
import { triggerPayoutTransfer, retryFailedPayout, unblockPayoutsWithAccounts, reconcileSentPayouts } from "./payoutService";
import { executeAccountDeletion } from "./accountDeletionService";
import { verifyAuditChainIntegrity, safeRecordAudit } from "./audit";
import { runDailyReconciliation } from "./reconciliationService";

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
    // Only bill signed/active leases (a Pending lease is paid-but-unsigned and
    // must not accrue monthly charges).
    const activeLeases = await prisma.lease.findMany({
      where: {
        startDate: { lte: now },
        endDate: { gte: now },
        leaseStatus: { in: ["Active", "Signed"] },
      },
      include: { property: true, tenant: true },
    });

    let created = 0;
    let skippedScheduled = 0;

    for (const lease of activeLeases) {
      // Leases created through the move-in flow already carry a COMPLETE
      // term-aware schedule (every installment for the whole term, at the right
      // frequency — see buildRentSchedule). Generating an extra monthly bill on
      // top of that double-bills any non-Monthly lease (e.g. an annual tenant
      // would get 11 phantom monthly charges). So skip any lease that already
      // has a payment scheduled for the current month OR any future month — its
      // schedule already covers the period. Only legacy leases with no forward
      // coverage fall through to the monthly fallback below.
      const forwardCoverage = await prisma.payment.findFirst({
        where: {
          leaseId: lease.id,
          dueDate: { gte: monthStart },
        },
        select: { id: true },
      });

      if (forwardCoverage) {
        skippedScheduled++;
        continue;
      }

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

    console.log(
      `[CRON] Created ${created} fallback monthly payments; skipped ${skippedScheduled} leases already covered by their schedule (of ${activeLeases.length} active).`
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
          include: {
            property: { select: { name: true } },
            tenant: { select: { email: true, name: true } },
          },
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
          emailFn: payment.lease.tenant?.email
            ? () =>
                sendPaymentOverdueNotice({
                  tenantEmail: payment.lease.tenant!.email,
                  tenantName: payment.lease.tenant!.name,
                  propertyName: payment.lease.property.name,
                  amount: payment.amountDue,
                  dueDate: new Date(payment.dueDate).toLocaleDateString("en-NG", {
                    day: "numeric",
                    month: "long",
                    year: "numeric",
                  }),
                })
            : undefined,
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
    // Manager (agent) subscriptions
    const mgr = await prisma.subscription.updateMany({
      where: { status: "Active", plan: { not: "Free" }, endDate: { lt: now } },
      data: { status: "Expired" },
    });
    // Landlord subscriptions (Basic is the free tier)
    const ll = await prisma.landlordSubscription.updateMany({
      where: { status: "Active", plan: { not: "Basic" }, endDate: { lt: now } },
      data: { status: "Expired" },
    });
    if (mgr.count + ll.count > 0) {
      console.log(`[CRON] Expired ${mgr.count} manager + ${ll.count} landlord subscriptions.`);
    }

    // Reset monthly featured-listing usage on the 1st (both subscription types)
    if (now.getDate() === 1) {
      await prisma.subscription.updateMany({
        where: { status: "Active" },
        data: { featuredListingsUsed: 0 },
      });
      await prisma.landlordSubscription.updateMany({
        where: { status: "Active" },
        data: { featuredListingsUsed: 0 },
      });
      console.log("[CRON] Reset featured-listing usage for all active subscriptions.");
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

/**
 * Checks for SLA breaches on support tickets.
 * Runs every 15 minutes.
 */
async function checkSlaBreaches() {
  console.log("[CRON] Checking support ticket SLA breaches...");
  const now = new Date();

  try {
    const breached = await prisma.supportTicket.findMany({
      where: {
        slaDeadline: { lt: now },
        firstResponseAt: null,
        status: { notIn: ["Resolved", "Closed"] },
      },
      include: {
        assignedAdmin: { select: { cognitoId: true, email: true, name: true } },
      },
    });

    for (const ticket of breached) {
      if (ticket.assignedAdmin) {
        await tripleNotify({
          userCognitoId: ticket.assignedAdmin.cognitoId,
          userType: "admin",
          type: "SystemAlert",
          title: "SLA Breach",
          message: `Ticket ${ticket.ticketNumber}: "${ticket.subject}" has breached its SLA deadline.`,
          metadata: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
          socketEvent: "sla_warning",
          socketData: { ticketId: ticket.id, ticketNumber: ticket.ticketNumber },
          emailFn: () => sendSlaWarning({
            email: ticket.assignedAdmin!.email,
            name: ticket.assignedAdmin!.name,
            ticketNumber: ticket.ticketNumber,
            subject: ticket.subject,
          }),
        }).catch((err) => console.error("[CRON] SLA notification error:", err.message));
      }

      // Auto-escalate if SLA breached by 2x
      const slaMs = ticket.slaDeadline!.getTime() - ticket.createdAt.getTime();
      const elapsedMs = now.getTime() - ticket.createdAt.getTime();
      if (elapsedMs > slaMs * 2 && ticket.status !== "Escalated") {
        const superAdmin = await prisma.admin.findFirst({ where: { role: "SuperAdmin", isActive: true } });
        await prisma.supportTicket.update({
          where: { id: ticket.id },
          data: {
            status: "Escalated",
            priority: "Urgent",
            assignedAdminId: superAdmin?.id || ticket.assignedAdminId,
          },
        });
        console.log(`[CRON] Auto-escalated ticket ${ticket.ticketNumber}`);
      }
    }

    if (breached.length > 0) {
      console.log(`[CRON] Found ${breached.length} SLA-breached tickets.`);
    }
  } catch (error: any) {
    console.error("[CRON] SLA check error:", error.message);
  }
}

/**
 * Auto-closes resolved tickets after 72 hours with no reopen.
 * Runs daily at 04:00.
 */
async function autoCloseResolvedTickets() {
  console.log("[CRON] Auto-closing resolved tickets...");
  const cutoff = new Date(Date.now() - 72 * 60 * 60 * 1000);

  try {
    const result = await prisma.supportTicket.updateMany({
      where: {
        status: "Resolved",
        resolvedAt: { lt: cutoff },
      },
      data: { status: "Closed", closedAt: new Date() },
    });

    if (result.count > 0) {
      console.log(`[CRON] Auto-closed ${result.count} resolved tickets.`);
    }
  } catch (error: any) {
    console.error("[CRON] Auto-close error:", error.message);
  }
}

/**
 * Auto-triggers pending payouts for recipients with verified accounts.
 * Runs every 6 hours.
 */
async function processAutomaticPayouts() {
  console.log("[CRON] Processing automatic payouts...");

  try {
    // Respect the settlement hold: only release payouts with no hold or whose
    // hold window has elapsed. (Admin manual settle bypasses this entirely.)
    const pendingPayouts = await prisma.payout.findMany({
      where: {
        status: "Pending",
        OR: [{ holdUntil: null }, { holdUntil: { lte: new Date() } }],
      },
      select: { id: true, recipientType: true, recipientCognitoId: true },
    });

    let triggered = 0;
    let autoCompleted = 0;

    for (const payout of pendingPayouts) {
      const result = await triggerPayoutTransfer(payout.id);
      if (result.success) {
        if (payout.recipientType === "havyn") {
          autoCompleted++;
        } else {
          triggered++;
        }
      }
    }

    console.log(`[CRON] Auto-completed ${autoCompleted} havyn payouts, triggered ${triggered} transfers.`);
  } catch (error: any) {
    console.error("[CRON] Error processing automatic payouts:", error.message);
  }
}

/**
 * Retries failed payouts that haven't exceeded max retries.
 * Runs daily at 06:00.
 */
async function retryFailedPayoutsJob() {
  console.log("[CRON] Retrying failed payouts...");

  try {
    const failedPayouts = await prisma.payout.findMany({
      where: { status: "Failed", retryCount: { lt: 3 } },
      select: { id: true },
    });

    let retried = 0;
    let succeeded = 0;

    for (const payout of failedPayouts) {
      const result = await retryFailedPayout(payout.id);
      retried++;
      if (result.success) succeeded++;
    }

    console.log(`[CRON] Retried ${retried} payouts, ${succeeded} succeeded.`);
  } catch (error: any) {
    console.error("[CRON] Error retrying failed payouts:", error.message);
  }
}

/**
 * Processes scheduled account deletions past grace period.
 * Runs daily at 05:00.
 */
async function processScheduledDeletions() {
  console.log("[CRON] Processing scheduled account deletions...");
  const now = new Date();

  try {
    const due = await prisma.accountDeletion.findMany({
      where: {
        status: "Scheduled",
        scheduledFor: { lte: now },
      },
    });

    let processed = 0;
    for (const deletion of due) {
      const result = await executeAccountDeletion(
        deletion.cognitoId,
        deletion.userType as "tenant" | "manager" | "landlord"
      );
      if (result.success) processed++;
    }

    if (due.length > 0) {
      console.log(`[CRON] Processed ${processed}/${due.length} account deletions.`);
    }
  } catch (error: any) {
    console.error("[CRON] Error processing deletions:", error.message);
  }
}

/**
 * Phase 4: scans BlockedNoAccount payouts and transitions to Pending whenever
 * the recipient has finally added a verified PayoutAccount. Runs every 15 min.
 */
async function unblockPayoutsCron() {
  try {
    const result = await unblockPayoutsWithAccounts();
    if (result.unblocked > 0) {
      console.log(`[CRON] Unblocked ${result.unblocked}/${result.scanned} payouts.`);
    }
  } catch (err: any) {
    console.error("[CRON] Unblock payouts error:", err.message);
  }
}

/**
 * Safety net for payouts stuck in "Sent": re-queries Paystack for their true
 * transfer status and applies the same Sent→Completed/Failed/Reversed
 * transitions the `transfer.*` webhook would, in case that webhook was missed.
 * Runs every 30 min; only touches rows Sent for >30 min so the webhook gets
 * first crack.
 */
async function reconcileSentPayoutsCron() {
  try {
    const result = await reconcileSentPayouts();
    if (result.completed || result.failed || result.reversed || result.errored) {
      console.log(
        `[CRON] Reconciled ${result.scanned} Sent payouts → ${result.completed} completed, ${result.failed} failed, ${result.reversed} reversed, ${result.pending} still pending, ${result.errored} errored.`
      );
    }
  } catch (err: any) {
    console.error("[CRON] Reconcile Sent payouts error:", err.message);
  }
}

/**
 * Phase 4: caution-deposit escrow lifecycle.
 *  - Held holds whose lease ended → flip to PendingRelease, set 7-day claim window.
 *  - PendingRelease past claim window with no pending DepositClaim → Released
 *    (transfer back to tenant happens via separate Payout pipeline).
 *  - Adjudicated past counter-dispute window with no tenant dispute → Final.
 * Runs daily at 04:30.
 */
async function escrowLifecycleCron() {
  console.log("[CRON] Running caution-deposit escrow lifecycle...");
  const now = new Date();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  try {
    // (a0) Auto-complete shortlet bookings whose stay has ended.
    const completed = await prisma.booking.updateMany({
      where: {
        status: { in: ["Confirmed", "CheckedIn"] },
        checkOut: { lte: now },
        paidAt: { not: null },
      },
      data: { status: "Completed" },
    });
    if (completed.count > 0) {
      console.log(`[CRON] Auto-completed ${completed.count} bookings past checkout.`);
    }

    // (a) Held + lease ended OR booking checked out → PendingRelease.
    // Shortlets use a shorter 2-day claim window than long-let security deposits.
    const twoDaysMs = 2 * 24 * 60 * 60 * 1000;
    const expiredHolds = await prisma.escrowHold.findMany({
      where: {
        status: "Held",
        OR: [
          { lease: { endDate: { lte: now } } },
          { booking: { checkOut: { lte: now } } },
        ],
      },
      include: { lease: true, booking: true },
      take: 200,
    });
    for (const hold of expiredHolds) {
      const isBooking = !!hold.bookingId;
      await prisma.escrowHold.update({
        where: { id: hold.id },
        data: {
          status: "PendingRelease",
          claimWindowEndsAt: new Date(now.getTime() + (isBooking ? twoDaysMs : sevenDaysMs)),
        },
      });
      await safeRecordAudit({
        action: "escrow.pending_release",
        entityType: "EscrowHold",
        entityId: hold.id,
        metadata: { leaseId: hold.leaseId, bookingId: hold.bookingId, claimWindowDays: isBooking ? 2 : 7 },
        actor: { actorType: "Cron", actorId: "cron:escrow_lifecycle" },
      });
    }

    // (b) PendingRelease past window, no pending claim → Released to tenant.
    const releasable = await prisma.escrowHold.findMany({
      where: {
        status: "PendingRelease",
        claimWindowEndsAt: { lte: now },
      },
      include: { claims: { where: { status: { in: ["Pending", "Adjudicated", "TenantDisputed"] } } } },
      take: 200,
    });
    for (const hold of releasable) {
      if (hold.claims.length > 0) continue; // claim filed; admin owns it now
      await prisma.escrowHold.update({
        where: { id: hold.id },
        data: { status: "Released", releasedAmount: hold.amount, releasedAt: now },
      });
      await safeRecordAudit({
        action: "escrow.auto_released",
        entityType: "EscrowHold",
        entityId: hold.id,
        metadata: { releasedAmount: hold.amount },
        actor: { actorType: "Cron", actorId: "cron:escrow_lifecycle" },
      });
      // Note: actual Paystack transfer to the tenant is enqueued by the
      // controller layer / a follow-up job; this cron just transitions state.
    }

    // (c) Adjudicated past counter-dispute window → Final.
    const finalizable = await prisma.escrowHold.findMany({
      where: {
        status: "Adjudicated",
        counterDisputeWindowEndsAt: { lte: now },
      },
      take: 200,
    });
    for (const hold of finalizable) {
      // Mark the related claim as Final
      await prisma.depositClaim.updateMany({
        where: { escrowHoldId: hold.id, status: "Adjudicated" },
        data: { status: "Final" },
      });
      await prisma.escrowHold.update({
        where: { id: hold.id },
        data: { status: "PartialRelease", releasedAt: now },
      });
      await safeRecordAudit({
        action: "deposit_claim.finalized",
        entityType: "EscrowHold",
        entityId: hold.id,
        actor: { actorType: "Cron", actorId: "cron:escrow_lifecycle" },
      });
    }

    console.log(
      `[CRON] Escrow lifecycle: ${expiredHolds.length} → PendingRelease, ${releasable.length} eligible release, ${finalizable.length} finalized`
    );
  } catch (err: any) {
    console.error("[CRON] Escrow lifecycle error:", err.message);
  }
}

/**
 * Phase 7: daily reconciliation + anomaly detection.
 *  - Paid payments without a revenue ledger entry (silent revenue loss)
 *  - Completed refunds without an AdjustmentRefund row
 *  - Refund spike vs 30-day baseline
 *  - Failed-payout burst
 *  - Escrow holds past claim window without auto-release
 * Runs daily at 05:30 (after most other end-of-day jobs have settled).
 */
async function dailyReconciliationCron() {
  console.log("[CRON] Running daily reconciliation + anomaly detection...");
  try {
    const result = await runDailyReconciliation();
    if (result.findingsCount === 0) {
      console.log("[CRON] Reconciliation clean — 0 findings.");
    } else {
      console.warn(`[CRON] Reconciliation found ${result.findingsCount} issues.`);
    }
  } catch (err: any) {
    console.error("[CRON] Reconciliation error:", err.message);
  }
}

/**
 * Walks the entire AuditLog chain and verifies hash integrity. Any tampering
 * (retroactive edit, deletion of a row) breaks the chain and shows up here.
 * Runs daily at 03:30. On failure, writes a SystemAlert audit row that future
 * SuperAdmin notification jobs can pick up.
 */
async function checkAuditChainIntegrity() {
  console.log("[CRON] Verifying audit log chain integrity...");
  try {
    const result = await verifyAuditChainIntegrity();
    if (!result.ok) {
      console.error(`[CRON] AUDIT CHAIN BROKEN: ${result.message}`);
      await safeRecordAudit({
        action: "audit_log.integrity_alert",
        entityType: "AuditLog",
        entityId: "chain",
        metadata: {
          firstBrokenId: result.firstBrokenId?.toString() ?? null,
          rowsChecked: result.rowsChecked,
          message: result.message,
        },
        actor: { actorType: "Cron", actorId: "cron:audit_integrity" },
      });
    } else {
      console.log(`[CRON] Audit chain integrity OK: ${result.rowsChecked} rows verified`);
    }
  } catch (err) {
    console.error("[CRON] Audit integrity check error:", err);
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

  // Every 15 minutes — SLA breach check
  cron.schedule("*/15 * * * *", checkSlaBreaches);

  // Daily at 04:00 — auto-close resolved tickets
  cron.schedule("0 4 * * *", autoCloseResolvedTickets);

  // Every 6 hours — auto-process pending payouts
  cron.schedule("0 */6 * * *", processAutomaticPayouts);

  // Daily at 06:00 — retry failed payouts
  cron.schedule("0 6 * * *", retryFailedPayoutsJob);

  // Daily at 05:00 — process scheduled account deletions
  cron.schedule("0 5 * * *", processScheduledDeletions);

  // Daily at 03:30 — verify audit log chain integrity
  cron.schedule("30 3 * * *", checkAuditChainIntegrity);

  // Every 15 minutes — auto-unblock payouts where recipient added an account
  cron.schedule("*/15 * * * *", unblockPayoutsCron);

  // Every 30 minutes — reconcile payouts stuck in "Sent" (missed transfer webhook)
  cron.schedule("*/30 * * * *", reconcileSentPayoutsCron);

  // Daily at 04:30 — caution-deposit escrow lifecycle transitions
  cron.schedule("30 4 * * *", escrowLifecycleCron);

  // Daily at 05:30 — reconciliation + anomaly detection
  cron.schedule("30 5 * * *", dailyReconciliationCron);

  console.log("[CRON] Scheduled automation jobs.");
}
