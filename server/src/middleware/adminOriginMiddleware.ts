import { NextFunction, Request, Response } from "express";

// ─── ADMIN-ONLY ORIGIN ENFORCEMENT ──────────────────────────
// Phase 3 splits the admin app onto its own subdomain (admin.havyn.homes /
// admin-dev.havyn.homes). This middleware enforces that requests hitting
// /admin/* originate from that subdomain — even though authMiddleware already
// gates on role, defense-in-depth means we also reject the *origin* of any
// admin request that didn't come from the admin frontend. This blunts the
// blast radius of a stolen admin token + a leaked CSRF cookie or an XSS on
// the user-facing site.
//
// Behaviour:
//   * If ADMIN_ALLOWED_ORIGINS is unset, the middleware is a no-op (legacy
//     mode — useful while the subdomain split is in progress and admins are
//     still using havyn.homes/admin)
//   * If set, it requires the Origin or Referer header to match one of the
//     allowed origins. Server-to-server / curl requests (no Origin) are
//     rejected unless STRICT_ADMIN_ORIGIN_ALLOW_NO_ORIGIN === "true".
//
// Env:
//   ADMIN_ALLOWED_ORIGINS=https://admin.havyn.homes,https://admin-dev.havyn.homes
//   STRICT_ADMIN_ORIGIN_ALLOW_NO_ORIGIN=false   (default)

function parseAllowed(): string[] {
  const raw = process.env.ADMIN_ALLOWED_ORIGINS;
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function adminOriginMiddleware(req: Request, res: Response, next: NextFunction): void {
  const allowed = parseAllowed();
  if (allowed.length === 0) {
    // Legacy mode — admin subdomain isn't configured yet.
    return next();
  }

  const origin = (req.headers.origin as string) || null;
  const referer = (req.headers.referer as string) || null;

  if (!origin && !referer) {
    if (process.env.STRICT_ADMIN_ORIGIN_ALLOW_NO_ORIGIN === "true") {
      return next();
    }
    res.status(403).json({
      code: "admin_origin_required",
      message: "Admin requests must come from the admin frontend.",
    });
    return;
  }

  const matches = (candidate: string | null): boolean => {
    if (!candidate) return false;
    try {
      const url = new URL(candidate);
      const normalized = `${url.protocol}//${url.host}`;
      return allowed.includes(normalized);
    } catch {
      return false;
    }
  };

  if (!matches(origin) && !matches(referer)) {
    res.status(403).json({
      code: "admin_origin_denied",
      message: "This origin is not authorized to access admin endpoints.",
    });
    return;
  }

  next();
}
