import { PrismaClient } from "@prisma/client";

// Singleton PrismaClient to prevent multiple instances in development
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

// Attach audit safety-net middleware. Imported lazily to avoid circular import
// (audit.ts imports from this file). Guarded so we only attach once even if
// the module is re-imported in dev hot-reload.
declare global {
  // eslint-disable-next-line no-var
  var __havynAuditAttached: boolean | undefined;
}
if (!globalThis.__havynAuditAttached) {
  // Defer require until after `prisma` has been assigned to break the circular
  // import safely.
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { attachAuditMiddleware } = require("./audit") as typeof import("./audit");
  attachAuditMiddleware(prisma);
  globalThis.__havynAuditAttached = true;
}
