import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import {
  enrollTotp,
  verifyTotpCode,
  verifyBackupCode,
  isMfaEnrolled,
  disableTotp,
  regenerateBackupCodes,
} from "../lib/totp";
import { recordAudit, safeRecordAudit } from "../lib/audit";

// ─── ENROLLMENT ─────────────────────────────────────────────
// POST /mfa/enroll
// Body: { confirmationCode?: string }  (second call confirms after scanning QR)
//
// Flow:
//   1. First call: returns secret + QR code data URL + backup codes (saved
//      pessimistically as enabled=true so we can verify in step 2). The user
//      scans the QR and stores backup codes.
//   2. Second call (with confirmationCode): we verify, mark lastVerifiedAt.
// To keep the API simple we use a single endpoint and require the caller to
// manage the two steps in their UI.

async function getCallerEmail(req: Request): Promise<{ email: string; userType: string } | null> {
  const id = req.user?.id;
  if (!id) return null;
  const role = (req.user!.role || "").toLowerCase();

  if (role === "tenant") {
    const t = await prisma.tenant.findUnique({ where: { cognitoId: id } });
    return t ? { email: t.email, userType: "tenant" } : null;
  }
  if (role === "manager") {
    const m = await prisma.manager.findUnique({ where: { cognitoId: id } });
    return m ? { email: m.email, userType: "manager" } : null;
  }
  if (role === "landlord") {
    const l = await prisma.landlord.findUnique({ where: { cognitoId: id } });
    return l ? { email: l.email, userType: "landlord" } : null;
  }
  if (role === "admin") {
    const a = await prisma.admin.findUnique({ where: { cognitoId: id } });
    return a ? { email: a.email, userType: "admin" } : null;
  }
  return null;
}

// POST /mfa/enroll
export async function enrollMfa(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const profile = await getCallerEmail(req);
    if (!profile) {
      res.status(404).json({ message: "User profile not found" });
      return;
    }

    // If already enrolled, refuse — they must explicitly disable + re-enroll
    const existing = await prisma.userMfa.findUnique({
      where: { userCognitoId: req.user.id },
    });
    if (existing && existing.enabled) {
      res.status(409).json({
        code: "already_enrolled",
        message: "MFA is already enrolled. Disable existing MFA first to re-enroll.",
      });
      return;
    }

    const result = await enrollTotp({
      userCognitoId: req.user.id,
      userType: profile.userType as "tenant" | "manager" | "landlord" | "admin",
      email: profile.email,
    });

    await recordAudit({
      action: "user.mfa.enrolled",
      entityType: "UserMfa",
      entityId: req.user.id,
      metadata: { userType: profile.userType },
    });

    // Return secret + QR + backup codes ONCE. Frontend must show backup codes
    // and prompt the user to save them — they can't be retrieved later.
    res.json({
      secret: result.secret,
      otpauthUrl: result.otpauthUrl,
      qrCodeDataUrl: result.qrCodeDataUrl,
      backupCodes: result.backupCodes,
    });
  } catch (err) {
    console.error("[mfa] enrollMfa error:", err);
    res.status(500).json({ message: "Failed to enroll MFA" });
  }
}

// POST /mfa/verify
// Body: { code: string, for?: string }
// Used both to confirm initial enrollment and for step-up MFA in active sessions.
export async function verifyMfa(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    const { code, for: context } = req.body as { code?: string; for?: string };
    if (!code || typeof code !== "string") {
      res.status(400).json({ message: "Code is required" });
      return;
    }

    let ok = await verifyTotpCode({
      userCognitoId: req.user.id,
      code,
      context,
      ipAddress: req.ip,
    });
    let usedBackupCode = false;
    if (!ok) {
      // Try backup code path — single-use
      ok = await verifyBackupCode({
        userCognitoId: req.user.id,
        code,
        ipAddress: req.ip,
      });
      usedBackupCode = ok;
    }

    if (!ok) {
      await safeRecordAudit({
        action: "user.mfa.verify_failed",
        entityType: "UserMfa",
        entityId: req.user.id,
        metadata: { context, ip: req.ip },
      });
      res.status(401).json({ code: "invalid_code", message: "Invalid code" });
      return;
    }

    await recordAudit({
      action: "user.mfa.verify_success",
      entityType: "UserMfa",
      entityId: req.user.id,
      metadata: { context, usedBackupCode },
    });

    res.json({ ok: true, usedBackupCode });
  } catch (err) {
    console.error("[mfa] verifyMfa error:", err);
    res.status(500).json({ message: "Failed to verify MFA" });
  }
}

// GET /mfa/status
export async function getMfaStatus(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    const mfa = await prisma.userMfa.findUnique({
      where: { userCognitoId: req.user.id },
    });
    res.json({
      enrolled: !!(mfa && mfa.enabled),
      enrolledAt: mfa?.enrolledAt ?? null,
      lastVerifiedAt: mfa?.lastVerifiedAt ?? null,
      backupCodesRemaining: mfa?.backupCodesHashed.length ?? 0,
    });
  } catch (err) {
    console.error("[mfa] getMfaStatus error:", err);
    res.status(500).json({ message: "Failed to fetch MFA status" });
  }
}

// POST /mfa/disable
// Requires fresh TOTP verification (mfaMiddleware applied at route level).
export async function disableMfa(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const enrolled = await isMfaEnrolled(req.user.id);
    if (!enrolled) {
      res.status(404).json({ message: "MFA is not enrolled" });
      return;
    }

    await disableTotp(req.user.id);

    await recordAudit({
      action: "user.mfa.disabled",
      entityType: "UserMfa",
      entityId: req.user.id,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error("[mfa] disableMfa error:", err);
    res.status(500).json({ message: "Failed to disable MFA" });
  }
}

// POST /mfa/backup-codes/regenerate
// Returns new backup codes ONCE. Old ones are invalidated.
export async function regenerateBackupCodesController(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    const enrolled = await isMfaEnrolled(req.user.id);
    if (!enrolled) {
      res.status(404).json({ message: "MFA is not enrolled" });
      return;
    }
    const codes = await regenerateBackupCodes(req.user.id);
    await recordAudit({
      action: "user.mfa.backup_codes_regenerated",
      entityType: "UserMfa",
      entityId: req.user.id,
    });
    res.json({ backupCodes: codes });
  } catch (err) {
    console.error("[mfa] regenerateBackupCodesController error:", err);
    res.status(500).json({ message: "Failed to regenerate backup codes" });
  }
}
