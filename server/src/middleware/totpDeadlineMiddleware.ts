import { NextFunction, Request, Response } from "express";
import { prisma } from "../lib/prisma";

// 14-day enforcement window from §11.2 of FINANCIAL_AND_ADMIN_BUILD_PLAN.md.
// Landlords and managers receive money on the platform, so account compromise
// = direct financial loss. They have 14 days from role assignment to enroll
// TOTP; after that we hard-block their dashboard until they enroll.
//
// Reads `mfaEnrollmentDeadline` if set, otherwise falls back to
// `createdAt + 14 days`. This means existing rows don't need a backfill — the
// fallback computes the deadline retroactively. New rows can have the deadline
// set explicitly at creation time so it's frozen even if `createdAt` is later
// migrated.
const ENFORCED_ROLES = new Set(["landlord", "manager"]);
const GRACE_DAYS = 14;
const GRACE_MS = GRACE_DAYS * 24 * 60 * 60 * 1000;

function isDevBypassActive(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.DEV_AUTH_BYPASS === "true"
  );
}

export async function enforceTotpDeadline(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) return next();
  const role = (req.user.role || "").toLowerCase();
  if (!ENFORCED_ROLES.has(role)) return next();

  // Local dev / seed data shouldn't be gated — the createdAt on seeded users
  // is months old, which would block every dev login. The dev bypass already
  // signals "this is not a real session," so trust it.
  if (isDevBypassActive()) return next();

  // If the caller already has TOTP enabled, short-circuit before any other
  // queries.
  const mfa = await prisma.userMfa.findUnique({
    where: { userCognitoId: req.user.id },
    select: { enabled: true },
  });
  if (mfa?.enabled) return next();

  // Look up the deadline (or compute from createdAt if not yet set).
  let deadline: Date | null = null;
  let createdAt: Date | null = null;
  if (role === "landlord") {
    const row = await prisma.landlord.findUnique({
      where: { cognitoId: req.user.id },
      select: { mfaEnrollmentDeadline: true, createdAt: true },
    });
    deadline = row?.mfaEnrollmentDeadline ?? null;
    createdAt = row?.createdAt ?? null;
  } else if (role === "manager") {
    const row = await prisma.manager.findUnique({
      where: { cognitoId: req.user.id },
      select: { mfaEnrollmentDeadline: true, createdAt: true },
    });
    deadline = row?.mfaEnrollmentDeadline ?? null;
    createdAt = row?.createdAt ?? null;
  }

  if (!deadline && createdAt) {
    deadline = new Date(createdAt.getTime() + GRACE_MS);
  }
  // If we can't determine a deadline (no row found), fail open — auth already
  // proved the token is valid; downstream handlers will produce a 404.
  if (!deadline) return next();

  if (Date.now() > deadline.getTime()) {
    res.status(403).json({
      code: "totp_enrollment_required",
      message:
        "Two-factor authentication enrollment is required to continue. Set it up under Settings → Security.",
      deadline: deadline.toISOString(),
    });
    return;
  }

  next();
}
