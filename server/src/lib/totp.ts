import crypto from "crypto";
import { authenticator } from "otplib";
import { HashAlgorithms } from "@otplib/core";
import qrcode from "qrcode";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";

// ─── TOTP CONFIG ────────────────────────────────────────────
// 30-second window, 6-digit codes (RFC 6238). Allow ±1 step (±30s) drift.
authenticator.options = {
  step: 30,
  digits: 6,
  window: 1,
  algorithm: HashAlgorithms.SHA1,
};

// ─── ENCRYPTION OF TOTP SEEDS AT REST ───────────────────────
// AES-GCM with key from MFA_ENCRYPTION_KEY env (32-byte hex).
// In production this should be backed by AWS KMS but for v1 a server-side
// rotated env key is sufficient. The IV is per-record and stored alongside
// the ciphertext (not secret), so leaking IVs is not a problem — only the key
// matters.

function getEncryptionKey(): Buffer {
  const hex = process.env.MFA_ENCRYPTION_KEY;
  if (!hex) {
    throw new Error("MFA_ENCRYPTION_KEY is not set");
  }
  if (hex.length !== 64) {
    throw new Error("MFA_ENCRYPTION_KEY must be a 32-byte (64 hex chars) key");
  }
  return Buffer.from(hex, "hex");
}

export function encryptSecret(plaintext: string): { ciphertext: string; iv: string } {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12); // 96-bit IV for GCM
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  // Bundle ciphertext + auth tag as base64. Tag is 16 bytes appended.
  return {
    ciphertext: Buffer.concat([ct, tag]).toString("base64"),
    iv: iv.toString("base64"),
  };
}

export function decryptSecret(ciphertextB64: string, ivB64: string): string {
  const key = getEncryptionKey();
  const iv = Buffer.from(ivB64, "base64");
  const data = Buffer.from(ciphertextB64, "base64");
  // Last 16 bytes are the auth tag
  const ct = data.subarray(0, data.length - 16);
  const tag = data.subarray(data.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

// ─── BACKUP CODES ───────────────────────────────────────────
// 8 single-use codes, each 10 chars (5 hex bytes). Stored as bcrypt hashes.
// Returned in plaintext ONCE at enrollment, never recoverable.

export function generateBackupCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    codes.push(crypto.randomBytes(5).toString("hex"));
  }
  return codes;
}

export async function hashBackupCodes(codes: string[]): Promise<string[]> {
  return Promise.all(codes.map((c) => bcrypt.hash(c, 10)));
}

// ─── ENROLLMENT ─────────────────────────────────────────────

export interface EnrollmentResult {
  secret: string;            // base32 — shown to user once for manual entry
  otpauthUrl: string;        // for QR code generators
  qrCodeDataUrl: string;     // ready-to-render data: URL
  backupCodes: string[];     // shown ONCE
}

export async function enrollTotp(args: {
  userCognitoId: string;
  userType: "tenant" | "manager" | "landlord" | "admin";
  email: string;
  issuer?: string;
}): Promise<EnrollmentResult> {
  // Generate fresh secret
  const secret = authenticator.generateSecret();
  const issuer = args.issuer ?? "Havyn";
  const otpauthUrl = authenticator.keyuri(args.email, issuer, secret);
  const qrCodeDataUrl = await qrcode.toDataURL(otpauthUrl);

  // Encrypt secret + generate backup codes
  const enc = encryptSecret(secret);
  const backupCodes = generateBackupCodes();
  const backupCodesHashed = await hashBackupCodes(backupCodes);

  // Upsert UserMfa — replacing any prior enrollment for this user
  await prisma.userMfa.upsert({
    where: { userCognitoId: args.userCognitoId },
    create: {
      userCognitoId: args.userCognitoId,
      userType: args.userType,
      totpSecretEncrypted: enc.ciphertext,
      totpSecretIv: enc.iv,
      backupCodesHashed,
      enabled: true,
    },
    update: {
      totpSecretEncrypted: enc.ciphertext,
      totpSecretIv: enc.iv,
      backupCodesHashed,
      enrolledAt: new Date(),
      enabled: true,
    },
  });

  return { secret, otpauthUrl, qrCodeDataUrl, backupCodes };
}

// ─── VERIFICATION ───────────────────────────────────────────

export async function verifyTotpCode(args: {
  userCognitoId: string;
  code: string;
  context?: string;            // e.g. "refund.process"
  ipAddress?: string;
}): Promise<boolean> {
  const mfa = await prisma.userMfa.findUnique({
    where: { userCognitoId: args.userCognitoId },
  });
  if (!mfa || !mfa.enabled) return false;

  const secret = decryptSecret(mfa.totpSecretEncrypted, mfa.totpSecretIv);
  const ok = authenticator.verify({ token: args.code, secret });
  if (!ok) return false;

  // Track verification for step-up MFA freshness checks
  await prisma.userMfa.update({
    where: { userCognitoId: args.userCognitoId },
    data: { lastVerifiedAt: new Date() },
  });
  await prisma.mfaVerification.create({
    data: {
      userCognitoId: args.userCognitoId,
      verificationFor: args.context,
      ipAddress: args.ipAddress,
    },
  });
  return true;
}

// Backup-code verification — single use. Re-uses the backup-code hash array,
// removing the matching entry on success.
export async function verifyBackupCode(args: {
  userCognitoId: string;
  code: string;
  ipAddress?: string;
}): Promise<boolean> {
  const mfa = await prisma.userMfa.findUnique({
    where: { userCognitoId: args.userCognitoId },
  });
  if (!mfa || !mfa.enabled) return false;

  for (let i = 0; i < mfa.backupCodesHashed.length; i++) {
    const match = await bcrypt.compare(args.code, mfa.backupCodesHashed[i]);
    if (match) {
      const remaining = mfa.backupCodesHashed.filter((_, idx) => idx !== i);
      await prisma.userMfa.update({
        where: { userCognitoId: args.userCognitoId },
        data: { backupCodesHashed: remaining, lastVerifiedAt: new Date() },
      });
      await prisma.mfaVerification.create({
        data: {
          userCognitoId: args.userCognitoId,
          verificationFor: "backup_code",
          ipAddress: args.ipAddress,
        },
      });
      return true;
    }
  }
  return false;
}

// ─── STEP-UP FRESHNESS ──────────────────────────────────────
// "Has this user verified MFA recently enough for the requested action?"

export async function isMfaFresh(args: {
  userCognitoId: string;
  withinMinutes?: number;
}): Promise<boolean> {
  const cutoff = new Date(Date.now() - (args.withinMinutes ?? 5) * 60 * 1000);
  const recent = await prisma.mfaVerification.findFirst({
    where: { userCognitoId: args.userCognitoId, verifiedAt: { gte: cutoff } },
    orderBy: { verifiedAt: "desc" },
  });
  return !!recent;
}

export async function isMfaEnrolled(userCognitoId: string): Promise<boolean> {
  const mfa = await prisma.userMfa.findUnique({ where: { userCognitoId } });
  return !!(mfa && mfa.enabled);
}

// ─── DISABLE / REGENERATE ───────────────────────────────────

export async function disableTotp(userCognitoId: string): Promise<void> {
  await prisma.userMfa.update({
    where: { userCognitoId },
    data: { enabled: false },
  });
}

export async function regenerateBackupCodes(userCognitoId: string): Promise<string[]> {
  const codes = generateBackupCodes();
  const hashed = await hashBackupCodes(codes);
  await prisma.userMfa.update({
    where: { userCognitoId },
    data: { backupCodesHashed: hashed },
  });
  return codes;
}
