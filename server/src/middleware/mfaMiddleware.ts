import { NextFunction, Request, Response } from "express";
import { isMfaFresh, isMfaEnrolled } from "../lib/totp";

// Local dev-login (DEV_AUTH_BYPASS) can never satisfy a real TOTP step-up, so
// MFA-gated admin actions (payouts, platform settings, lawyer-stamp upload, etc.)
// would be permanently un-testable in development. Mirror the exact conditions
// authMiddleware uses to accept the dev bypass and short-circuit the freshness
// check when — and only when — they hold. This stays development-only because
// both NODE_ENV and DEV_AUTH_BYPASS are server-side env vars.
const isDevBypassRequest = (req: Request): boolean => {
  if (process.env.NODE_ENV !== "development") return false;
  if (process.env.DEV_AUTH_BYPASS !== "true") return false;
  const secret = process.env.DEV_AUTH_BYPASS_SECRET;
  if (secret && req.headers["x-dev-auth-secret"] !== secret) return false;
  return Boolean(req.headers["x-dev-user-id"]);
};

// ─── STEP-UP MFA MIDDLEWARE ─────────────────────────────────
// Requires the authenticated user to have verified TOTP within the last
// `withinMinutes` minutes. Used to gate sensitive operations (refunds, payouts,
// bank-account changes, role changes, platform settings).
//
// Frontend flow when this returns 403 with code=mfa_required:
//   1. Show TOTP input modal
//   2. Submit code to /mfa/verify (with `for: "<action>"` to label the verification)
//   3. Retry the original action

export function requireFreshMfa(opts?: { withinMinutes?: number; required?: boolean }) {
  const withinMinutes = opts?.withinMinutes ?? 5;
  const required = opts?.required ?? true;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    // Development dev-login bypass — see note above.
    if (isDevBypassRequest(req)) {
      next();
      return;
    }

    const enrolled = await isMfaEnrolled(req.user.id);
    if (!enrolled) {
      if (required) {
        res.status(403).json({
          code: "mfa_not_enrolled",
          message: "Two-factor authentication is required for this action. Please enroll TOTP first.",
        });
        return;
      }
      return next();
    }

    const fresh = await isMfaFresh({ userCognitoId: req.user.id, withinMinutes });
    if (!fresh) {
      res.status(403).json({
        code: "mfa_required",
        message: "Please verify your authenticator code to continue.",
        withinMinutes,
      });
      return;
    }

    next();
  };
}
