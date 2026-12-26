// ─── BOOT-TIME ENVIRONMENT SAFETY ───────────────────────────
// Audit MEDIUM-3: several controls are gated on env vars whose misconfiguration
// silently weakens or disables security (dev auth bypass, admin-origin
// enforcement, CORS). A single wrong value in production can mean full auth
// bypass. This module fails the process closed at boot rather than serving
// traffic in an unsafe state.

const isProd = process.env.NODE_ENV === "production";

// Secrets/config the server cannot safely run without in production.
const REQUIRED_IN_PROD = [
  "DATABASE_URL",
  "SUPABASE_URL", // token issuer + JWKS location
  "ALLOWED_ORIGINS",
  "PAYSTACK_SECRET_KEY",
];

// Recommended but non-fatal — log a loud warning so operators notice.
const RECOMMENDED_IN_PROD = [
  "ADMIN_ALLOWED_ORIGINS", // without it, adminOriginMiddleware is a no-op
  // Admin frontend base URL (https://admin.havyn.homes) — admin invite links
  // and admin-facing emails point here after the subdomain split.
  "ADMIN_APP_URL",
  "SMILE_PARTNER_ID",
  "SES_WEBHOOK_SECRET",
  // Email delivery: without an explicit, SES-verified from-address on the live
  // domain, transactional email (welcome, receipts, notifications) silently
  // fails — SES rejects sends from an unverified identity.
  "SES_FROM_EMAIL",
  "SES_CONFIGURATION_SET", // per-stream bounce/complaint tracking on every send
  "AWS_REGION", // SES + S3 clients need a region; unset → sends throw
  // Compliance exports: the audit-log export endpoint HARD-FAILS (500) without
  // this secret, and financial CSV exports ship unsigned without it.
  "AUDIT_EXPORT_SIGNING_SECRET",
];

export function assertProductionEnv(): void {
  if (!isProd) {
    // Even outside production, the dev auth bypass trusts client-supplied
    // identity headers with no token. It is ONLY ever safe on a developer's
    // local machine. If it's enabled on any deployed environment (staging /
    // preview running with NODE_ENV != production), shout — this is the most
    // common way a "non-prod" box becomes a full auth bypass. (audit L-2)
    if (process.env.DEV_AUTH_BYPASS === "true") {
      console.warn(
        "[env] WARNING: DEV_AUTH_BYPASS=true and NODE_ENV is not 'production'. " +
          "This disables real authentication. Ensure this is a LOCAL machine only — " +
          "never a shared or internet-reachable environment."
      );
    }
    return; // dev/staging may run with relaxed config
  }

  const fatal: string[] = [];

  // 1. The dev auth bypass must NEVER be active in production. It trusts
  //    client-supplied identity headers with no token.
  if (process.env.DEV_AUTH_BYPASS === "true") {
    fatal.push("DEV_AUTH_BYPASS must not be 'true' in production (auth bypass).");
  }

  // 2. Required secrets/config must be present.
  for (const key of REQUIRED_IN_PROD) {
    if (!process.env[key] || process.env[key]!.trim() === "") {
      fatal.push(`${key} is required in production but is unset.`);
    }
  }
  // Admin invite / offboarding. Supabase's current name is SUPABASE_SECRET_KEY;
  // the legacy SUPABASE_SERVICE_ROLE_KEY is still accepted.
  if (
    !process.env.SUPABASE_SECRET_KEY?.trim() &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()
  ) {
    fatal.push("SUPABASE_SECRET_KEY is required in production but is unset.");
  }

  // 3. CORS must not silently fall back to the localhost-only default.
  const origins = process.env.ALLOWED_ORIGINS || "";
  if (isProd && origins.includes("localhost")) {
    fatal.push("ALLOWED_ORIGINS contains 'localhost' in production.");
  }

  // AWS-only settings don't apply when email goes over SMTP and files go to
  // an S3-compatible store (R2) — don't warn about them there.
  const notApplicable = new Set<string>();
  if (process.env.SMTP_HOST) {
    notApplicable.add("SES_WEBHOOK_SECRET");
    notApplicable.add("SES_CONFIGURATION_SET");
  }
  if (process.env.SMTP_HOST && process.env.S3_ENDPOINT) notApplicable.add("AWS_REGION");

  for (const key of RECOMMENDED_IN_PROD) {
    if (notApplicable.has(key)) continue;
    if (!process.env[key] || process.env[key]!.trim() === "") {
      console.warn(`[env] WARNING: ${key} is unset in production — review whether this control should be enabled.`);
    }
  }

  if (fatal.length > 0) {
    console.error("[env] Refusing to start due to unsafe production configuration:");
    for (const msg of fatal) console.error(`  - ${msg}`);
    process.exit(1);
  }

  console.log("[env] Production environment checks passed.");
}
