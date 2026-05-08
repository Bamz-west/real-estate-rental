import { NextFunction, Request, Response } from "express";
import { checkAdminSession } from "../lib/adminSession";

// Per-request gate that enforces the §11 / §13 phase 2 admin session policy.
// Mounts BEFORE the admin routes that should require an active session.
//
// Exempt paths (must be hit before the session row exists):
//   * GET  /admin/me/:cognitoId         — admin-login fetches this to confirm tier
//   * POST /admin/session/start         — creates the session row
//   * POST /admin/session/end           — logout
//
// Dev bypass mode skips the check entirely. The bypass already proves intent
// and creates fake users with no real Cognito token, so there's nothing to
// hash anyway.
const EXEMPT_PATTERNS: RegExp[] = [
  /^\/me\/[^/]+$/,
  /^\/session\/start$/,
  /^\/session\/end$/,
];

function isExempt(path: string): boolean {
  return EXEMPT_PATTERNS.some((re) => re.test(path));
}

function isDevBypassActive(req: Request): boolean {
  if (process.env.NODE_ENV !== "development") return false;
  if (process.env.DEV_AUTH_BYPASS !== "true") return false;
  return Boolean(req.headers["x-dev-user-id"]);
}

export async function requireActiveAdminSession(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }
  if ((req.user.role || "").toLowerCase() !== "admin") {
    return next();
  }
  if (isDevBypassActive(req)) {
    return next();
  }
  if (isExempt(req.path)) {
    return next();
  }

  const token = req.headers.authorization?.split(" ")[1];
  if (!token) {
    res.status(401).json({ code: "no_token", message: "Missing bearer token." });
    return;
  }

  const result = await checkAdminSession(token);
  if (!result.ok) {
    res.status(401).json({ code: result.code, message: result.message });
    return;
  }
  next();
}
