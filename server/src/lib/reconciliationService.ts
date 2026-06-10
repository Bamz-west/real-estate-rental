import { prisma } from "./prisma";
import { safeRecordAudit } from "./audit";
import { tripleNotify } from "./notifications";

// ─── DAILY RECONCILIATION + ANOMALY DETECTION ────────────────
// Phase 7 hardening: catch silent failures (revenue line missing for a paid
// payment, refund without an offsetting ledger entry, unusual activity bursts).
// Each finding produces a tamper-evident audit row + a notification to all
// active SuperAdmins so problems can't sit unobserved.
//
// All checks are READ-ONLY against transactional tables; nothing here mutates
// the source of truth. The dashboard is the place to act on findings.

interface Finding {
  kind: string;
  severity: "info" | "warning" | "critical";
  message: string;
  metadata?: Record<string, unknown>;
}

async function notifySuperAdmins(findings: Finding[]): Promise<void> {
  if (findings.length === 0) return;
  const supers = await prisma.admin.findMany({
    where: { role: "SuperAdmin", isActive: true },
    select: { cognitoId: true },
  });
  if (supers.length === 0) return;

  const critical = findings.filter((f) => f.severity === "critical").length;
  const warning = findings.filter((f) => f.severity === "warning").length;
  const summary = `${findings.length} findings — ${critical} critical, ${warning} warnings`;

  for (const a of supers) {
    await tripleNotify({
      userCognitoId: a.cognitoId,
      userType: "admin",
      type: "SystemAlert",
      title: "Daily reconciliation report",
      message: summary,
      metadata: { findings },
      socketEvent: "reconciliation_report",
      socketData: { summary, findings },
    }).catch((err) => console.error("[recon] notify error:", err.message));
  }
}

// 1) Paid payments without a corresponding revenue ledger entry. We expect
// every Paid Payment to crystallize a RevenueRentCommission (or, for off-rent
// flows, application/legal/late-penalty). If a Paid payment has zero ledger
// rows referencing its id, something silently dropped between the webhook and
// recordRevenue() — flag it.
async function findPaymentsWithoutLedger(since: Date): Promise<Finding[]> {
  const orphans = await prisma.$queryRaw<Array<{ id: number; amountPaid: number }>>`
    SELECT p.id, p."amountPaid"
    FROM "Payment" p
    LEFT JOIN "RevenueLedger" rl
      ON rl."paymentId" = p.id
      AND rl.type IN ('RevenueRentCommission', 'RevenueApplicationFee', 'RevenueLegalFee', 'RevenueServiceFee', 'RevenueAgencyFee', 'RevenueLatePenalty')
    WHERE p."paymentStatus" = 'Paid'
      AND p."paymentDate" >= ${since}
      AND rl.id IS NULL
    LIMIT 100
  `;

  if (orphans.length === 0) return [];
  return [
    {
      kind: "ledger.payment_orphan",
      severity: "critical",
      message: `${orphans.length} paid payments have no revenue ledger entry`,
      metadata: { paymentIds: orphans.map((o) => o.id), totalAmountNaira: orphans.reduce((a, o) => a + o.amountPaid, 0) },
    },
  ];
}

// 2) Completed refunds without a corresponding AdjustmentRefund entry. Same
// reasoning as #1 — every Completed refund should produce a negative ledger row.
async function findRefundsWithoutLedger(since: Date): Promise<Finding[]> {
  const orphans = await prisma.$queryRaw<Array<{ id: number; amount: number }>>`
    SELECT r.id, r.amount
    FROM "Refund" r
    LEFT JOIN "RevenueLedger" rl
      ON rl."refundId" = r.id
      AND rl.type = 'AdjustmentRefund'
    WHERE r.status = 'Completed'
      AND r."processedAt" >= ${since}
      AND rl.id IS NULL
    LIMIT 100
  `;

  if (orphans.length === 0) return [];
  return [
    {
      kind: "ledger.refund_orphan",
      severity: "critical",
      message: `${orphans.length} completed refunds have no AdjustmentRefund ledger entry`,
      metadata: { refundIds: orphans.map((o) => o.id), totalAmountNaira: orphans.reduce((a, o) => a + o.amount, 0) },
    },
  ];
}

// 3) Refund-to-revenue ratio anomaly. If today's refunds are > 3x the
// 30-day rolling average refund volume, flag — could be a billing bug, fraud
// ring, or a tenant-facing UX issue triggering mass cancellations.
async function findRefundSpike(today: Date): Promise<Finding[]> {
  const todayStart = new Date(today);
  todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(todayStart);
  todayEnd.setDate(todayEnd.getDate() + 1);

  const thirtyDaysAgo = new Date(todayStart);
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [todayAgg, monthAgg] = await Promise.all([
    prisma.refund.aggregate({
      where: { createdAt: { gte: todayStart, lt: todayEnd } },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.refund.aggregate({
      where: { createdAt: { gte: thirtyDaysAgo, lt: todayStart } },
      _sum: { amount: true },
      _count: true,
    }),
  ]);

  const todayAmount = todayAgg._sum.amount || 0;
  const dailyAvg = (monthAgg._sum.amount || 0) / 30;

  // Need at least ₦100k baseline to avoid ratio noise on quiet days.
  if (todayAmount > 100_000 && dailyAvg > 0 && todayAmount > dailyAvg * 3) {
    return [
      {
        kind: "anomaly.refund_spike",
        severity: "warning",
        message: `Refunds today (₦${todayAmount.toLocaleString()}) are ${(todayAmount / dailyAvg).toFixed(1)}x the 30-day daily average (₦${Math.round(dailyAvg).toLocaleString()})`,
        metadata: { todayAmount, dailyAvg, todayCount: todayAgg._count, monthlyCount: monthAgg._count },
      },
    ];
  }
  return [];
}

// 4) Failed-payout spike. A burst of failed payouts usually means a Paystack
// outage, expired bearer token, or a config mistake — surface immediately.
async function findFailedPayoutSpike(today: Date): Promise<Finding[]> {
  const since = new Date(today);
  since.setHours(0, 0, 0, 0);

  const failed = await prisma.payout.count({
    where: {
      status: "Failed",
      OR: [{ lastAttemptAt: { gte: since } }, { createdAt: { gte: since } }],
    },
  });

  if (failed >= 10) {
    return [
      {
        kind: "anomaly.payout_failures",
        severity: "critical",
        message: `${failed} payouts failed today — investigate Paystack/recipient status`,
        metadata: { failedCount: failed },
      },
    ];
  }
  if (failed >= 3) {
    return [
      {
        kind: "anomaly.payout_failures",
        severity: "warning",
        message: `${failed} payouts failed today`,
        metadata: { failedCount: failed },
      },
    ];
  }
  return [];
}

// 5) Stuck escrow holds. A PendingRelease hold past its claim window with no
// claim should have been auto-released by the lifecycle cron. If we find any,
// the cron itself is broken.
async function findStuckEscrow(now: Date): Promise<Finding[]> {
  const stuck = await prisma.escrowHold.findMany({
    where: {
      status: "PendingRelease",
      claimWindowEndsAt: { lt: new Date(now.getTime() - 60 * 60 * 1000) }, // >1h past window
    },
    include: { claims: { where: { status: { in: ["Pending", "Adjudicated", "TenantDisputed"] } } } },
    take: 50,
  });
  const stuckIds = stuck.filter((h) => h.claims.length === 0).map((h) => h.id);
  if (stuckIds.length === 0) return [];
  return [
    {
      kind: "anomaly.escrow_stuck",
      severity: "warning",
      message: `${stuckIds.length} escrow holds past claim window without auto-release`,
      metadata: { escrowHoldIds: stuckIds },
    },
  ];
}

export async function runDailyReconciliation(): Promise<{ findingsCount: number; findings: Finding[] }> {
  const now = new Date();
  // Look back 24h for orphan checks; 30d window is handled inside spike checks.
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const checks = await Promise.allSettled([
    findPaymentsWithoutLedger(since),
    findRefundsWithoutLedger(since),
    findRefundSpike(now),
    findFailedPayoutSpike(now),
    findStuckEscrow(now),
  ]);

  const findings: Finding[] = [];
  for (const c of checks) {
    if (c.status === "fulfilled") findings.push(...c.value);
    else console.error("[recon] check failed:", c.reason);
  }

  // Always audit the run itself so the chain shows we executed the check.
  await safeRecordAudit({
    action: "reconciliation.run",
    entityType: "System",
    entityId: 0,
    metadata: {
      findingsCount: findings.length,
      kinds: findings.map((f) => f.kind),
    },
    actor: { actorType: "Cron", actorId: "cron:reconciliation" },
  });

  // Audit and alert on each finding so even the silent ones leave a trail.
  for (const f of findings) {
    await safeRecordAudit({
      action: `reconciliation.finding.${f.kind}`,
      entityType: "System",
      entityId: 0,
      metadata: f as unknown as Record<string, unknown>,
      actor: { actorType: "Cron", actorId: "cron:reconciliation" },
    });
  }
  await notifySuperAdmins(findings);

  return { findingsCount: findings.length, findings };
}
