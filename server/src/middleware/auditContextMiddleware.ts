import { NextFunction, Request, Response } from "express";
import { withAuditContext, AuditContext } from "../lib/audit";

// Express middleware that wraps the request handler in an AsyncLocalStorage
// context so any recordAudit() call inside the request automatically picks up
// the actor's cognitoId, IP, and user agent without needing to pass `req` down.

export function auditContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const ctx: AuditContext = {
    actorType: req.user ? "User" : "System",
    actorId: req.user?.id ?? null,
    actorIp: req.ip ?? null,
    actorUserAgent: req.headers["user-agent"] ?? null,
  };
  withAuditContext(ctx, () => {
    next();
  });
}
