import { prisma } from "./prisma";
import { safeRecordAudit } from "./audit";
import { tripleNotify } from "./notifications";

// Phase 7 anomaly detection — per-admin action bursts. Distinct from the daily
// reconciliation checks in `reconciliationService.ts`, which look at
// platform-wide aggregates. This file fires inline at action-time so a rogue
// admin or a buggy script can't issue 100 refunds in 5 minutes before the
// nightly cron notices.

const REFUND_BURST_THRESHOLD = 10;
const REFUND_BURST_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const REFUND_BURST_DEDUPE_WINDOW_MS = 60 * 60 * 1000; // re-alert at most once/hr

async function notifyAllSuperAdmins(args: {
  title: string;
  message: string;
  metadata: Record<string, unknown>;
}): Promise<void> {
  const supers = await prisma.admin.findMany({
    where: { role: "SuperAdmin", isActive: true },
    select: { cognitoId: true },
  });
  for (const a of supers) {
    await tripleNotify({
      userCognitoId: a.cognitoId,
      userType: "admin",
      type: "SystemAlert",
      title: args.title,
      message: args.message,
      metadata: args.metadata,
      socketEvent: "admin_anomaly",
      socketData: args.metadata,
    }).catch((err) =>
      console.error("[adminAnomaly] notify error:", err.message)
    );
  }
}

// Counts the caller's `refund.processed` audit rows in the last hour. If the
// count just reached the threshold, write an anomaly row + alert SuperAdmins.
// Designed to be called AFTER the originating refund.processed audit row is
// recorded — that way the threshold is inclusive of the action that triggered
// the check.
export async function checkAdminRefundBurst(adminCognitoId: string): Promise<void> {
  try {
    const since = new Date(Date.now() - REFUND_BURST_WINDOW_MS);
    const count = await prisma.auditLog.count({
      where: {
        action: "refund.processed",
        actorId: adminCognitoId,
        eventTime: { gte: since },
      },
    });

    if (count < REFUND_BURST_THRESHOLD) return;

    // Dedupe: don't re-alert if we already wrote an anomaly row for this admin
    // in the dedupe window. Without this we'd notify on every refund past 10
    // and bury the SuperAdmins in pages.
    const dedupeSince = new Date(Date.now() - REFUND_BURST_DEDUPE_WINDOW_MS);
    const recentAlert = await prisma.auditLog.findFirst({
      where: {
        action: "anomaly.refund_admin_burst",
        entityId: adminCognitoId,
        eventTime: { gte: dedupeSince },
      },
      select: { id: true },
    });
    if (recentAlert) return;

    const admin = await prisma.admin.findUnique({
      where: { cognitoId: adminCognitoId },
      select: { name: true, email: true, role: true },
    });

    const metadata = {
      adminCognitoId,
      adminEmail: admin?.email,
      adminName: admin?.name,
      adminRole: admin?.role,
      count,
      windowMinutes: REFUND_BURST_WINDOW_MS / 60000,
      threshold: REFUND_BURST_THRESHOLD,
    };

    await safeRecordAudit({
      action: "anomaly.refund_admin_burst",
      entityType: "Admin",
      entityId: adminCognitoId,
      metadata,
      actor: { actorType: "System", actorId: "anomaly-detector" },
    });

    await notifyAllSuperAdmins({
      title: "Refund burst detected",
      message: `${admin?.name || adminCognitoId} processed ${count} refunds in the last hour (threshold: ${REFUND_BURST_THRESHOLD}).`,
      metadata,
    });
  } catch (err) {
    // Anomaly detection is best-effort — never block the refund flow on it.
    console.error("[adminAnomaly] checkAdminRefundBurst error:", err);
  }
}
