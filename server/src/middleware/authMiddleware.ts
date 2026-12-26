import { NextFunction, Request, Response } from "express";
import { verifyAccessToken } from "../lib/supabaseAuth";
import { updateAuditContext } from "../lib/audit";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: string;
      };
    }
  }
}

// Dev bypass is only usable when:
//   1. NODE_ENV is explicitly "development" (not "staging", "preview", or undefined)
//   2. DEV_AUTH_BYPASS === "true"
//   3. (optional) DEV_AUTH_BYPASS_SECRET is set on the server — if present, the
//      client must send a matching x-dev-auth-secret header. Most local setups
//      leave this unset; it's defense-in-depth for shared dev environments.
//
// A browser-readable "secret" isn't actually secret, so #3 is treated as
// belt-and-suspenders rather than the primary control. The real safety net
// is that NODE_ENV + DEV_AUTH_BYPASS are both server-side env vars that nobody
// accidentally sets in production.
const isDevBypass = (req: Request): boolean => {
  if (process.env.NODE_ENV !== "development") return false;
  if (process.env.DEV_AUTH_BYPASS !== "true") return false;
  const secret = process.env.DEV_AUTH_BYPASS_SECRET;
  if (secret && req.headers["x-dev-auth-secret"] !== secret) return false;
  return true;
};

export const authMiddleware = (allowedRoles: string[]) => {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    if (isDevBypass(req) && req.headers["x-dev-user-id"]) {
      const devId = req.headers["x-dev-user-id"] as string;
      const devRole = (req.headers["x-dev-user-role"] as string) || "";

      req.user = { id: devId, role: devRole };
      updateAuditContext({ actorType: "User", actorId: devId });

      if (!allowedRoles.includes(devRole.toLowerCase())) {
        res.status(403).json({ message: "Access Denied" });
        return;
      }

      return next();
    }

    const token = req.headers.authorization?.split(" ")[1];

    if (!token) {
      res.status(401).json({ message: "Unauthorized: No token provided" });
      return;
    }

    try {
      const verified = await verifyAccessToken(token);
      const userRole = verified.role;

      req.user = {
        id: verified.id,
        role: userRole,
      };
      updateAuditContext({ actorType: "User", actorId: verified.id });

      const hasAccess = allowedRoles.includes(userRole.toLowerCase());

      if (!hasAccess) {
        res.status(403).json({ message: "Access Denied" });
        return;
      }
    } catch (error) {
      console.error("Token verification failed");
      res.status(401).json({ message: "Unauthorized: Invalid or expired token" });
      return;
    }

    next();
  };
};

// Enforces that the :authId URL parameter matches the authenticated user.
// Admins bypass this check. Use on self-service user routes.
export const requireSelf = (paramName: string = "authId") => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }
    if (req.user.role === "admin") {
      return next();
    }
    const paramId = req.params[paramName];
    if (!paramId || paramId !== req.user.id) {
      res.status(403).json({ message: "Access Denied" });
      return;
    }
    next();
  };
};
