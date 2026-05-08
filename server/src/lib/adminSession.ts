import { createHash } from "crypto";
import { prisma } from "./prisma";
import { safeRecordAudit } from "./audit";

// §11 / §13 phase 2: admin session hardening.
//   * 15-min idle timeout — abandoned consoles auto-close.
//   * 8h absolute timeout — even an in-use console rotates daily.
//   * 1 concurrent session — a new login on another device kills the prior one.
//
// The `AdminSession` row stores SHA-256 of the Cognito ID token, so the token
// itself never sits at rest. On `requireActiveAdminSession` we look up the row
// by hash, confirm its `status === "Active"`, and check both timeouts.
const IDLE_MS = 15 * 60 * 1000;
const ABSOLUTE_MS = 8 * 60 * 60 * 1000;

export type AdminSessionStatus =
  | "Active"
  | "Superseded"
  | "IdleExpired"
  | "AbsoluteExpired"
  | "LoggedOut";

export type AdminSessionRejection =
  | { ok: false; code: "no_session" | "superseded" | "logged_out" | "idle_timeout" | "absolute_timeout"; message: string };

export type AdminSessionResult =
  | { ok: true; sessionId: number }
  | AdminSessionRejection;

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// Called from POST /admin/session/start once Cognito + TOTP both succeed.
// Marks any prior Active session for this admin as Superseded so concurrent
// logins on other devices are killed.
export async function startAdminSession(args: {
  adminCognitoId: string;
  token: string;
}): Promise<{ sessionId: number }> {
  const tokenHash = hashToken(args.token);

  await prisma.$transaction(async (tx) => {
    await tx.adminSession.updateMany({
      where: { adminCognitoId: args.adminCognitoId, status: "Active" },
      data: { status: "Superseded", endedAt: new Date(), endReason: "newer_session" },
    });

    await tx.adminSession.upsert({
      where: { tokenHash },
      create: {
        adminCognitoId: args.adminCognitoId,
        tokenHash,
        status: "Active",
      },
      update: {
        status: "Active",
        lastActivityAt: new Date(),
        createdAt: new Date(),
        endedAt: null,
        endReason: null,
      },
    });
  });

  const session = await prisma.adminSession.findUnique({
    where: { tokenHash },
    select: { id: true },
  });

  await safeRecordAudit({
    action: "admin.session.start",
    entityType: "AdminSession",
    entityId: String(session?.id ?? ""),
    metadata: { adminCognitoId: args.adminCognitoId },
    actor: { actorType: "User", actorId: args.adminCognitoId },
  });

  return { sessionId: session!.id };
}

// Called per-request by `requireActiveAdminSession` middleware. Validates
// status + idle/absolute timeouts and bumps `lastActivityAt`.
export async function checkAdminSession(token: string): Promise<AdminSessionResult> {
  const tokenHash = hashToken(token);
  const session = await prisma.adminSession.findUnique({ where: { tokenHash } });
  if (!session) {
    return { ok: false, code: "no_session", message: "Sign in to the admin portal." };
  }

  if (session.status === "Superseded") {
    return { ok: false, code: "superseded", message: "Another sign-in superseded this session." };
  }
  if (session.status === "LoggedOut") {
    return { ok: false, code: "logged_out", message: "Session ended. Sign in again." };
  }
  if (session.status !== "Active") {
    // IdleExpired / AbsoluteExpired left over from a prior request.
    return {
      ok: false,
      code: session.status === "AbsoluteExpired" ? "absolute_timeout" : "idle_timeout",
      message: "Session expired. Sign in again.",
    };
  }

  const now = Date.now();
  const idleAge = now - session.lastActivityAt.getTime();
  const absoluteAge = now - session.createdAt.getTime();

  if (absoluteAge > ABSOLUTE_MS) {
    await prisma.adminSession.update({
      where: { id: session.id },
      data: { status: "AbsoluteExpired", endedAt: new Date(), endReason: "absolute_timeout" },
    });
    return { ok: false, code: "absolute_timeout", message: "8-hour session limit reached. Sign in again." };
  }
  if (idleAge > IDLE_MS) {
    await prisma.adminSession.update({
      where: { id: session.id },
      data: { status: "IdleExpired", endedAt: new Date(), endReason: "idle_timeout" },
    });
    return { ok: false, code: "idle_timeout", message: "Session expired due to inactivity." };
  }

  await prisma.adminSession.update({
    where: { id: session.id },
    data: { lastActivityAt: new Date() },
  });
  return { ok: true, sessionId: session.id };
}

export async function endAdminSession(token: string): Promise<void> {
  const tokenHash = hashToken(token);
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash },
    select: { id: true, adminCognitoId: true, status: true },
  });
  if (!session || session.status !== "Active") return;

  await prisma.adminSession.update({
    where: { id: session.id },
    data: { status: "LoggedOut", endedAt: new Date(), endReason: "logout" },
  });

  await safeRecordAudit({
    action: "admin.session.end",
    entityType: "AdminSession",
    entityId: String(session.id),
    metadata: { adminCognitoId: session.adminCognitoId, reason: "logout" },
    actor: { actorType: "User", actorId: session.adminCognitoId },
  });
}
