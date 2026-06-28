// Admin tier matrix — single source of truth for what each tier can see.
// Mirrors server/src/middleware/adminRoleMiddleware.ts. The backend is the
// security boundary; this file just decides what the UI shows.

export type AdminTier =
  | "SuperAdmin"
  | "Admin"
  | "FinanceAdmin"
  | "SupportAdmin"
  | "PropertyOps"
  // Deprecated DB values still surface from existing rows; treat them as the
  // current equivalents for UI gating only.
  | "ContentModerator"
  | "SupportAgent";

export const ADMIN_TIERS: readonly AdminTier[] = [
  "SuperAdmin",
  "Admin",
  "FinanceAdmin",
  "SupportAdmin",
  "PropertyOps",
  "ContentModerator",
  "SupportAgent",
] as const;

const ALL: AdminTier[] = ["SuperAdmin", "Admin", "FinanceAdmin", "SupportAdmin", "PropertyOps", "ContentModerator", "SupportAgent"];

// Route → tiers permitted to see/visit. Used by the sidebar filter and
// RequireAdminTier page guard. Keep in sync with backend route gating.
export const ADMIN_ROUTE_TIERS: { href: string; allowed: AdminTier[] }[] = [
  { href: "/admin/dashboard", allowed: ALL },
  { href: "/admin/ops", allowed: ["SuperAdmin", "Admin", "PropertyOps"] },
  { href: "/admin/listings", allowed: ["SuperAdmin", "Admin", "ContentModerator"] },
  { href: "/admin/ownership", allowed: ["SuperAdmin", "Admin"] },
  { href: "/admin/users", allowed: ["SuperAdmin", "Admin", "ContentModerator"] },
  { href: "/admin/subscriptions", allowed: ["SuperAdmin", "Admin"] },
  { href: "/admin/fraud", allowed: ["SuperAdmin", "Admin", "ContentModerator"] },
  { href: "/admin/finance", allowed: ["SuperAdmin", "FinanceAdmin"] },
  { href: "/admin/refunds", allowed: ["SuperAdmin", "FinanceAdmin"] },
  { href: "/admin/reports", allowed: ["SuperAdmin", "Admin", "SupportAdmin", "SupportAgent"] },
  { href: "/admin/support", allowed: ["SuperAdmin", "Admin", "SupportAdmin", "SupportAgent"] },
  // SuperAdmin-only governance
  { href: "/admin/admins", allowed: ["SuperAdmin"] },
  { href: "/admin/settings", allowed: ["SuperAdmin"] },
  // Cross-tier governance
  { href: "/admin/audit", allowed: ["SuperAdmin", "FinanceAdmin"] },
  { href: "/admin/four-eyes", allowed: ["SuperAdmin", "FinanceAdmin"] },
];

export function canAccessAdminRoute(tier: AdminTier | undefined, href: string): boolean {
  if (!tier) return false;
  // Match by longest prefix so /admin/finance/payouts inherits /admin/finance.
  const matches = ADMIN_ROUTE_TIERS
    .filter((r) => href === r.href || href.startsWith(r.href + "/"))
    .sort((a, b) => b.href.length - a.href.length);
  if (matches.length === 0) return tier === "SuperAdmin"; // unknown admin paths are SuperAdmin-only
  return matches[0].allowed.includes(tier);
}

export function tierLabel(tier: AdminTier | undefined): string {
  if (!tier) return "Admin";
  if (tier === "ContentModerator") return "Admin";
  if (tier === "SupportAgent") return "Support Admin";
  return tier.replace(/([A-Z])/g, " $1").trim();
}
