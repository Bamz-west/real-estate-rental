import { NextFunction, Request, Response } from "express";
import { isMfaFresh, isMfaEnrolled } from "../lib/totp";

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
