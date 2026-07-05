import { NextFunction, Request, Response } from "express";
import { AdminRole } from "@prisma/client";
import { prisma } from "../lib/prisma";

// ─── ADMIN ROLE-TIER MIDDLEWARE ─────────────────────────────
// authMiddleware(["admin"]) gates the route to admins, but doesn't distinguish
// between SuperAdmin / Admin / FinanceAdmin / SupportAdmin. These helpers do.
//
// Usage:
//   router.post("/foo", authMiddleware(["admin"]), requireAdminRole(["SuperAdmin"]), handler)

export function requireAdminRole(allowed: AdminRole[]) {
  const allowedSet = new Set(allowed);

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ message: "Unauthorized" });
      return;
    }

    const admin = await prisma.admin.findUnique({
      where: { cognitoId: req.user.id },
    });
    if (!admin || !admin.isActive) {
      res.status(403).json({ message: "Active admin account required" });
      return;
    }
    if (!allowedSet.has(admin.role)) {
      res.status(403).json({
        code: "insufficient_role",
        message: `This action requires one of: ${allowed.join(", ")}`,
      });
      return;
    }

    // Stash the loaded admin row on the request for downstream handlers
    (req as Request & { admin?: typeof admin }).admin = admin;
    next();
  };
}

// Convenience wrappers
export const requireSuperAdmin = () => requireAdminRole(["SuperAdmin"]);
// Platform administration (governance-lite): the two general-management tiers.
// Use for actions that aren't finance/support/content specific but still must
// not be reachable by every admin (e.g. destructive user deletion, ownership).
export const requireAdmin = () => requireAdminRole(["SuperAdmin", "Admin"]);
export const requireFinanceAdmin = () => requireAdminRole(["SuperAdmin", "FinanceAdmin"]);
export const requireSupportAdmin = () =>
  requireAdminRole(["SuperAdmin", "Admin", "SupportAdmin", "SupportAgent"]);
export const requireOpsAdmin = () =>
  requireAdminRole(["SuperAdmin", "Admin", "ContentModerator"]);
// Havyn Ops Console — property operations only (no finance/governance).
export const requirePropertyOps = () =>
  requireAdminRole(["SuperAdmin", "Admin", "PropertyOps"]);
