// ═══════════════════════════════════════════════════════════════════════════
// RBAC MATRIX TEST
// ───────────────────────────────────────────────────────────────────────────
// Asserts, for EVERY admin role × EVERY sensitive admin route, that the
// role-tier guard (requireAdminRole and its wrappers) allows exactly the
// intended tiers and rejects everyone else with 403 { code: "insufficient_role" }.
//
// WHY THIS EXISTS
//   The July 2026 security review found the base /admin/* surface had NO
//   per-route tier gating — any admin role (SupportAgent, PropertyOps, …)
//   could delete users, approve listings and read the financial ledger. The
//   guards were added; this test pins them so a future route added without a
//   guard, or a guard accidentally removed in a refactor, fails CI instead of
//   shipping.
//
// HOW IT WORKS (no DB, no Cognito, no network)
//   * `src/lib/prisma` is mocked with a permissive stub. The ONLY meaningful
//     behaviour is `admin.findUnique`: a cognitoId of the form "rbac-<Role>"
//     resolves to an active Admin row with that role. Everything else returns
//     null/[]/{} so controllers that run after a PASSING guard fail softly
//     (404/400/500) instead of touching a real database.
//   * Authentication uses the server's own dev bypass (NODE_ENV=development +
//     DEV_AUTH_BYPASS=true + x-dev-user-id header), which authMiddleware,
//     requireActiveAdminSession and requireFreshMfa all honour. That leaves
//     requireAdminRole as the ONLY guard doing real work — exactly the unit
//     under test.
//   * For each route we assert:
//       - every DISALLOWED role gets 403 with code "insufficient_role"
//       - every ALLOWED role gets anything EXCEPT that (the controller may
//         still 400/404/500 against the stub — that's fine, the tier guard
//         let them through, which is what we're testing)
//
// RUN IT
//   cd server && npm test                      (runs the whole vitest suite)
//   cd server && npx vitest run src/routes/rbacMatrix.test.ts   (just this file)
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, beforeAll, vi } from "vitest";
import express from "express";
import request from "supertest";

// ─── Prisma stub ────────────────────────────────────────────
// Must be declared before importing any route module (vi.mock is hoisted).
vi.mock("../lib/prisma", () => {
  const RBAC_PREFIX = "rbac-";

  const modelStub = (model: string) =>
    new Proxy(
      {},
      {
        get(_t, method: string) {
          return async (args?: any) => {
            if (
              model === "admin" &&
              (method === "findUnique" || method === "findFirst")
            ) {
              const cid = args?.where?.cognitoId;
              if (typeof cid === "string" && cid.startsWith(RBAC_PREFIX)) {
                const role = cid.slice(RBAC_PREFIX.length);
                return {
                  id: 999,
                  cognitoId: cid,
                  email: `${role.toLowerCase()}@rbac.test`,
                  name: `RBAC ${role}`,
                  role,
                  isActive: true,
                  createdAt: new Date(),
                  updatedAt: new Date(),
                };
              }
              return null;
            }
            if (method === "findMany" || method === "groupBy") return [];
            if (method === "count") return 0;
            if (method === "findUnique" || method === "findFirst") return null;
            if (method === "aggregate") return { _sum: {}, _count: 0 };
            if (method === "updateMany" || method === "deleteMany" || method === "createMany")
              return { count: 0 };
            return {};
          };
        },
      }
    );

  const prisma: any = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === "$transaction")
          return async (arg: any) =>
            typeof arg === "function" ? arg(prisma) : Promise.all(arg);
        if (prop === "$queryRaw" || prop === "$queryRawUnsafe") return async () => [];
        if (prop === "$executeRaw" || prop === "$executeRawUnsafe") return async () => 0;
        if (prop === "$use") return () => {};
        if (prop === "$connect" || prop === "$disconnect") return async () => {};
        if (prop === "then") return undefined; // not a thenable
        return modelStub(String(prop));
      },
    }
  );

  return { prisma };
});

// Route modules import prisma (mocked above) transitively — import AFTER the mock.
import adminRoutes from "./adminRoutes";
import refundRoutes from "./refundRoutes";
import payoutRoutes from "./payoutRoutes";
import opsRoutes from "./opsRoutes";

// ─── Roles & matrix ─────────────────────────────────────────

const ALL_ROLES = [
  "SuperAdmin",
  "Admin",
  "FinanceAdmin",
  "SupportAdmin",
  "SupportAgent",
  "ContentModerator",
  "PropertyOps",
] as const;
type Role = (typeof ALL_ROLES)[number];

const SUPER: Role[] = ["SuperAdmin"];
const PLATFORM: Role[] = ["SuperAdmin", "Admin"];
const FINANCE: Role[] = ["SuperAdmin", "FinanceAdmin"];
const CONTENT: Role[] = ["SuperAdmin", "Admin", "ContentModerator"];
const SUPPORT: Role[] = ["SuperAdmin", "Admin", "SupportAdmin", "SupportAgent"];
const OPS: Role[] = ["SuperAdmin", "Admin", "PropertyOps"];

interface MatrixRoute {
  method: "get" | "post" | "put" | "delete";
  path: string;
  allowed: Role[];
}

// Keep in sync with client/src/lib/adminTiers.ts (ADMIN_ROUTE_TIERS) and the
// guards in adminRoutes.ts / refundRoutes.ts / payoutRoutes.ts / opsRoutes.ts.
const MATRIX: MatrixRoute[] = [
  // Listing moderation + fraud — content tier
  { method: "get", path: "/admin/listings", allowed: CONTENT },
  { method: "get", path: "/admin/listings/pending", allowed: CONTENT },
  { method: "put", path: "/admin/listings/1/approve", allowed: CONTENT },
  { method: "put", path: "/admin/listings/1/reject", allowed: CONTENT },
  { method: "put", path: "/admin/listings/1/suspend", allowed: CONTENT },
  { method: "put", path: "/admin/listings/1/verify", allowed: CONTENT },
  { method: "get", path: "/admin/listings/flagged", allowed: CONTENT },

  // User management — content tier (KYC verify happens on the users page)
  { method: "get", path: "/admin/users", allowed: CONTENT },
  { method: "get", path: "/admin/users/pending-verifications", allowed: CONTENT },
  { method: "put", path: "/admin/users/batch-verify", allowed: CONTENT },
  { method: "get", path: "/admin/users/some-user-id", allowed: CONTENT },
  { method: "put", path: "/admin/users/some-user-id/verify", allowed: CONTENT },

  // Reports + support — support tier
  { method: "get", path: "/admin/reports", allowed: SUPPORT },
  { method: "put", path: "/admin/reports/1/resolve", allowed: SUPPORT },
  { method: "put", path: "/admin/reports/1/dismiss", allowed: SUPPORT },
  { method: "get", path: "/admin/support/tickets", allowed: SUPPORT },
  { method: "get", path: "/admin/support/analytics", allowed: SUPPORT },
  { method: "put", path: "/admin/support/tickets/1/assign", allowed: SUPPORT },
  { method: "put", path: "/admin/support/tickets/1/status", allowed: SUPPORT },
  { method: "post", path: "/admin/support/faq", allowed: SUPPORT },

  // Financial reads + exports — finance tier
  { method: "get", path: "/admin/financial/overview", allowed: FINANCE },
  { method: "get", path: "/admin/financial/escrow", allowed: FINANCE },
  { method: "get", path: "/admin/financial/transactions", allowed: FINANCE },
  { method: "get", path: "/admin/financial/pnl", allowed: FINANCE },
  { method: "get", path: "/admin/financial/pnl/export", allowed: FINANCE },
  { method: "get", path: "/admin/financial/payments/export", allowed: FINANCE },
  { method: "get", path: "/admin/financial/payouts/export", allowed: FINANCE },
  { method: "get", path: "/admin/financial/refunds/export", allowed: FINANCE },
  { method: "get", path: "/admin/financial/escrow/export", allowed: FINANCE },
  { method: "get", path: "/admin/financial/deposit-claims/export", allowed: FINANCE },

  // Audit log — finance tier; chain verify is SuperAdmin-only
  { method: "get", path: "/admin/audit-log", allowed: FINANCE },
  { method: "get", path: "/admin/audit-log/export", allowed: FINANCE },
  { method: "post", path: "/admin/audit-log/verify", allowed: SUPER },

  // Four-eyes + deposit claims + payout config — finance tier
  { method: "get", path: "/admin/four-eyes", allowed: FINANCE },
  { method: "post", path: "/admin/four-eyes/1/approve", allowed: FINANCE },
  { method: "post", path: "/admin/four-eyes/1/reject", allowed: FINANCE },
  { method: "get", path: "/admin/deposit-claims", allowed: FINANCE },
  { method: "post", path: "/admin/deposit-claims/1/adjudicate", allowed: FINANCE },
  { method: "get", path: "/admin/properties/1/payout-config", allowed: FINANCE },
  { method: "put", path: "/admin/properties/1/payout-config", allowed: FINANCE },

  // Deliverability + destructive user actions — platform tier
  { method: "get", path: "/admin/email-suppressions", allowed: PLATFORM },
  { method: "delete", path: "/admin/email-suppressions/x%40y.test", allowed: PLATFORM },
  { method: "get", path: "/admin/deletions", allowed: PLATFORM },
  { method: "post", path: "/admin/users/some-user-id/delete", allowed: PLATFORM },

  // Ops team oversight (staff performance + revenue attribution) — platform tier
  { method: "get", path: "/admin/ops-agents", allowed: PLATFORM },
  { method: "get", path: "/admin/ops-agents/1", allowed: PLATFORM },

  // Platform settings + admin governance — SuperAdmin only
  { method: "get", path: "/admin/settings", allowed: SUPER },
  { method: "put", path: "/admin/settings", allowed: SUPER },
  { method: "get", path: "/admin/admins", allowed: SUPER },
  { method: "put", path: "/admin/admins/some-id/deactivate", allowed: SUPER },
  { method: "put", path: "/admin/admins/some-id/role", allowed: SUPER },
  { method: "get", path: "/admin/invitations", allowed: SUPER },
  { method: "post", path: "/admin/invitations", allowed: SUPER },

  // Refund money movement — finance tier
  { method: "get", path: "/refunds", allowed: FINANCE },
  { method: "put", path: "/refunds/1/review", allowed: FINANCE },
  { method: "put", path: "/refunds/1/process", allowed: FINANCE },

  // Payout money movement — finance tier
  { method: "post", path: "/payouts/bulk-trigger", allowed: FINANCE },
  { method: "post", path: "/payouts/1/trigger", allowed: FINANCE },
  { method: "post", path: "/payouts/1/retry", allowed: FINANCE },
  { method: "put", path: "/payouts/escrow/1/release", allowed: FINANCE },

  // Ops console — ops tier (assignment endpoints tighter: platform tier)
  { method: "get", path: "/ops/summary", allowed: OPS },
  { method: "get", path: "/ops/leases", allowed: OPS },
  { method: "get", path: "/ops/agents", allowed: PLATFORM },
  { method: "put", path: "/ops/landlords/some-id/assignment", allowed: PLATFORM },
];

// ─── Test app ───────────────────────────────────────────────

let app: express.Express;

beforeAll(() => {
  // Activate the server's own dev auth bypass so Cognito/session/MFA layers
  // pass and requireAdminRole is the only live guard.
  process.env.NODE_ENV = "development";
  process.env.DEV_AUTH_BYPASS = "true";
  delete process.env.DEV_AUTH_BYPASS_SECRET;
  delete process.env.ADMIN_ALLOWED_ORIGINS; // adminOriginMiddleware → no-op

  app = express();
  app.use(express.json());
  app.use("/admin", adminRoutes);
  app.use("/refunds", refundRoutes);
  app.use("/payouts", payoutRoutes);
  app.use("/ops", opsRoutes);
  // Swallow controller errors like the real app's errorHandler would — an
  // ALLOWED role reaching a controller that 500s against the stub is fine.
  app.use((err: any, _req: any, res: any, _next: any) => {
    res.status(500).json({ message: err?.message ?? "error" });
  });
});

function call(route: MatrixRoute, role: Role | "NoAdminRow") {
  const cognitoId = role === "NoAdminRow" ? "no-such-admin" : `rbac-${role}`;
  // No request body: a guard that rejects immediately can otherwise destroy the
  // socket while supertest is still flushing the body → flaky "socket hang up".
  // express.json() parses an empty body as {}, so controllers behave the same.
  return request(app)
    [route.method](route.path)
    .set("x-dev-user-id", cognitoId)
    .set("x-dev-user-role", "admin");
}

const isTierDenial = (res: request.Response) =>
  res.status === 403 && res.body?.code === "insufficient_role";

// ─── The matrix ─────────────────────────────────────────────

describe("RBAC matrix — admin route tier guards", () => {
  for (const route of MATRIX) {
    describe(`${route.method.toUpperCase()} ${route.path}`, () => {
      for (const role of ALL_ROLES) {
        const shouldAllow = route.allowed.includes(role);
        it(`${shouldAllow ? "allows" : "denies"} ${role}`, async () => {
          const res = await call(route, role);
          if (shouldAllow) {
            // The tier guard must NOT be what blocks an allowed role. The
            // controller may still 400/404/500 against the prisma stub.
            expect(
              isTierDenial(res),
              `expected ${role} to pass the tier guard but got insufficient_role`
            ).toBe(false);
          } else {
            expect(res.status, `expected 403 for ${role}, got ${res.status}`).toBe(403);
            expect(res.body?.code).toBe("insufficient_role");
          }
        });
      }

      it("denies a caller with no Admin row (403, active admin required)", async () => {
        const res = await call(route, "NoAdminRow");
        expect(res.status).toBe(403);
        // requireAdminRole's "no active admin" denial (no insufficient_role code)
        expect(res.body?.code).not.toBe("insufficient_role");
      });
    });
  }
});
