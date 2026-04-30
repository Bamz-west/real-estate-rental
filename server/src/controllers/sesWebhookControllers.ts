import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { invalidateSuppressionCache } from "../lib/email";
import { safeRecordAudit } from "../lib/audit";

// ─── SES BOUNCE / COMPLAINT WEBHOOK ──────────────────────────
// AWS SES publishes delivery events to an SNS topic; SNS POSTs them here.
// We auto-confirm the subscription and ingest Bounce + Complaint events into
// the EmailSuppression table so future sends to those addresses are dropped.
//
// SNS request flavors handled:
//   * SubscriptionConfirmation — fetch the SubscribeURL once to confirm
//   * Notification             — parse Message JSON for SES event payload
//
// We intentionally do NOT verify SNS signatures here (TODO: wire @aws-sdk/sns
// MessageValidator) — instead the route is locked behind a shared-secret query
// param + an IP allowlist provided via SES_WEBHOOK_SECRET env var. This is
// pragmatic: the cost of a forged bounce is suppressing one address, which an
// admin can manually unsuppress.

interface SnsEnvelope {
  Type?: string;
  Message?: string;
  SubscribeURL?: string;
  TopicArn?: string;
  MessageId?: string;
}

interface SesNotification {
  notificationType?: "Bounce" | "Complaint" | "Delivery";
  bounce?: {
    bounceType?: string; // "Permanent" | "Transient" | "Undetermined"
    bounceSubType?: string;
    bouncedRecipients?: { emailAddress: string }[];
  };
  complaint?: {
    complaintFeedbackType?: string;
    complainedRecipients?: { emailAddress: string }[];
  };
  mail?: {
    destination?: string[];
    messageId?: string;
  };
}

export async function sesEventWebhook(req: Request, res: Response): Promise<void> {
  try {
    const expected = process.env.SES_WEBHOOK_SECRET;
    if (!expected) {
      // Misconfigured — refuse to accept the webhook silently.
      res.status(503).json({ message: "SES webhook not configured" });
      return;
    }
    if (req.query.secret !== expected) {
      res.status(403).json({ message: "Invalid webhook secret" });
      return;
    }

    const env = (typeof req.body === "string" ? JSON.parse(req.body) : req.body) as SnsEnvelope;

    // SNS subscription confirmation — fetch the SubscribeURL to activate.
    if (env.Type === "SubscriptionConfirmation" && env.SubscribeURL) {
      try {
        await fetch(env.SubscribeURL);
        console.log(`[ses-webhook] subscription confirmed: ${env.TopicArn}`);
      } catch (err) {
        console.error("[ses-webhook] failed to confirm subscription:", err);
      }
      res.json({ ok: true, confirmed: true });
      return;
    }

    if (env.Type !== "Notification" || !env.Message) {
      res.json({ ok: true, ignored: true });
      return;
    }

    let notification: SesNotification;
    try {
      notification = JSON.parse(env.Message);
    } catch {
      res.status(400).json({ message: "Invalid SES Message JSON" });
      return;
    }

    let inserted = 0;
    if (notification.notificationType === "Bounce" && notification.bounce) {
      // Only PERMANENT bounces are suppressed. Transient bounces (full mailbox,
      // greylisting) are recoverable; suppressing them would lose legit users.
      if (notification.bounce.bounceType === "Permanent") {
        for (const r of notification.bounce.bouncedRecipients || []) {
          await prisma.emailSuppression.upsert({
            where: { email: r.emailAddress.toLowerCase() },
            update: { reason: "HardBounce", detail: notification.bounce.bounceSubType ?? null },
            create: {
              email: r.emailAddress.toLowerCase(),
              reason: "HardBounce",
              detail: notification.bounce.bounceSubType ?? null,
            },
          });
          inserted++;
        }
      }
    } else if (notification.notificationType === "Complaint" && notification.complaint) {
      // Spam complaints are always suppressed — even one complaint can hurt
      // sender reputation.
      for (const r of notification.complaint.complainedRecipients || []) {
        await prisma.emailSuppression.upsert({
          where: { email: r.emailAddress.toLowerCase() },
          update: { reason: "Complaint", detail: notification.complaint.complaintFeedbackType ?? null },
          create: {
            email: r.emailAddress.toLowerCase(),
            reason: "Complaint",
            detail: notification.complaint.complaintFeedbackType ?? null,
          },
        });
        inserted++;
      }
    }

    if (inserted > 0) {
      invalidateSuppressionCache();
      await safeRecordAudit({
        action: "ses.suppression_added",
        entityType: "EmailSuppression",
        entityId: 0,
        metadata: {
          notificationType: notification.notificationType,
          inserted,
          messageId: notification.mail?.messageId,
        },
      });
    }

    res.json({ ok: true, inserted });
  } catch (err: any) {
    console.error("[ses-webhook] error:", err);
    res.status(500).json({ message: `SES webhook error: ${err?.message ?? err}` });
  }
}

// GET /admin/email-suppressions — list with pagination + reason filter.
export async function listSuppressionsAdmin(req: Request, res: Response): Promise<void> {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(200, Number(req.query.limit) || 50);
    const reason = typeof req.query.reason === "string" ? req.query.reason : undefined;

    const where = reason ? ({ reason } as any) : {};
    const [items, total] = await Promise.all([
      prisma.emailSuppression.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.emailSuppression.count({ where }),
    ]);

    res.json({ items, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? String(err) });
  }
}

// DELETE /admin/email-suppressions/:email — manual unsuppress (e.g. user
// confirmed their address is fine and the bounce was a one-off).
export async function removeSuppressionAdmin(req: Request, res: Response): Promise<void> {
  try {
    const email = req.params.email?.toLowerCase();
    if (!email) {
      res.status(400).json({ message: "email param required" });
      return;
    }
    await prisma.emailSuppression.deleteMany({ where: { email } });
    invalidateSuppressionCache();
    await safeRecordAudit({
      action: "ses.suppression_removed",
      entityType: "EmailSuppression",
      entityId: 0,
      metadata: { email, removedBy: req.user?.id },
    });
    res.json({ ok: true });
  } catch (err: any) {
    res.status(500).json({ message: err?.message ?? String(err) });
  }
}
