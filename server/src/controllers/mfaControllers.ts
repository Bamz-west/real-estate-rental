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
  // Each labelled step is wrapped individually so the outer catch can report
  // *which* step blew up (db_lookup, totp_check, backup_check, audit_write).
  // Without this the generic 500 hides which subsystem actually failed.
  let stage: "db_lookup" | "totp_check" | "backup_check" | "audit_write" | "response" = "db_lookup";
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

    // Distinguish "no MFA enrolled" from "wrong code" so the admin login UI can
    // route a brand-new admin into the enrollment flow instead of looping on
    // a verify input that can never succeed.
    stage = "db_lookup";
    const mfaRow = await prisma.userMfa.findUnique({
      where: { userCognitoId: req.user.id },
      select: { enabled: true },
    });
    if (!mfaRow || !mfaRow.enabled) {
      res.status(404).json({
        code: "mfa_not_enrolled",
        message: "MFA is not enrolled for this account.",
      });
      return;
    }

    let ok = false;
    let usedBackupCode = false;
    try {
      stage = "totp_check";
      ok = await verifyTotpCode({
        userCognitoId: req.user.id,
        code,
        context,
        ipAddress: req.ip,
      });
      if (!ok) {
        stage = "backup_check";
        ok = await verifyBackupCode({
          userCognitoId: req.user.id,
          code,
          ipAddress: req.ip,
        });
        usedBackupCode = ok;
      }
    } catch (innerErr) {
      // Two distinct failure modes land here:
      //   1. Crypto: MFA_ENCRYPTION_KEY mismatch → decryptSecret throws.
      //   2. DB:     prisma write to UserMfa/MfaVerification fails (missing
      //              column, missing table, broken connection).
      // Distinguish by error name so the client gets a useful code.
      const err = innerErr as Error;
      const isPrisma =
        err?.constructor?.name?.startsWith("Prisma") ||
        /prisma|relation .* does not exist|column .* does not exist/i.test(err?.message ?? "");
      console.error(
        `[mfa] verifyMfa inner failure (stage=${stage}, prisma=${isPrisma}):`,
        err
      );
      await safeRecordAudit({
        action: "user.mfa.verify_failed",
        entityType: "UserMfa",
        entityId: req.user.id,
        metadata: { context, ip: req.ip, reason: isPrisma ? "db_failure" : "crypto_failure", stage },
      });
      if (isPrisma) {
        res.status(500).json({
          code: "mfa_db_failure",
          message:
            "MFA verification could not write to the database. Check that the " +
            "latest Prisma migrations are applied on this environment.",
          ...(process.env.NODE_ENV !== "production" && { debug: err.message }),
        });
      } else {
        res.status(500).json({
          code: "mfa_crypto_failure",
          message:
            "Unable to decrypt the stored MFA secret. The server's MFA_ENCRYPTION_KEY " +
            "may have changed since this account enrolled. Contact a SuperAdmin to re-enroll.",
          ...(process.env.NODE_ENV !== "production" && { debug: err.message }),
        });
      }
      return;
    }

    if (!ok) {
      stage = "audit_write";
      await safeRecordAudit({
        action: "user.mfa.verify_failed",
        entityType: "UserMfa",
        entityId: req.user.id,
        metadata: { context, ip: req.ip },
      });
      res.status(401).json({ code: "invalid_code", message: "Invalid code" });
      return;
    }

    // Use safeRecordAudit on the success path so a transient audit-chain
    // failure doesn't 500 a successful verify (the user already burned a
    // backup code; we don't want them locked out by an audit hiccup).
    stage = "audit_write";
    await safeRecordAudit({
      action: "user.mfa.verify_success",
      entityType: "UserMfa",
      entityId: req.user.id,
      metadata: { context, usedBackupCode },
    });

    stage = "response";
    res.json({ ok: true, usedBackupCode });
  } catch (err) {
    const e = err as Error;
    console.error(`[mfa] verifyMfa error (stage=${stage}):`, e);
    res.status(500).json({
      code: `mfa_verify_failed_${stage}`,
      message: `Failed to verify MFA at step "${stage}".`,
      ...(process.env.NODE_ENV !== "production" && { debug: e?.message }),
    });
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
