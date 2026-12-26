import express from "express";
import { createServer } from "http";
import dotenv from "dotenv";
import bodyParser from "body-parser";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import compression from "compression";
import rateLimit from "express-rate-limit";
import { authMiddleware } from "./middleware/authMiddleware";
import { auditContextMiddleware } from "./middleware/auditContextMiddleware";
import { startCronJobs } from "./lib/cron";
import { initSocket } from "./lib/socket";
import { prisma } from "./lib/prisma";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { assertProductionEnv } from "./lib/envCheck";

// ROUTE IMPORT
import tenantRoutes from "./routes/tenantRoutes";
import managerRoutes from "./routes/managerRoutes";
import propertyRoutes from "./routes/propertyRoutes";
import leaseRoutes from "./routes/leaseRoutes";
import applicationRoutes from "./routes/applicationRoutes";
import adminRoutes from "./routes/adminRoutes";
import reportRoutes from "./routes/reportRoutes";
import paymentRoutes from "./routes/paymentRoutes";
import reviewRoutes from "./routes/reviewRoutes";
import messageRoutes from "./routes/messageRoutes";
import notificationRoutes from "./routes/notificationRoutes";
import aiRoutes from "./routes/aiRoutes";
import maintenanceRoutes from "./routes/maintenanceRoutes";
import leaseRenewalRoutes from "./routes/leaseRenewalRoutes";
import savedSearchRoutes from "./routes/savedSearchRoutes";
import placesRoutes from "./routes/placesRoutes";
import subscriptionRoutes from "./routes/subscriptionRoutes";
import analyticsRoutes from "./routes/analyticsRoutes";
import verificationRoutes from "./routes/verificationRoutes";
import appealRoutes from "./routes/appealRoutes";
import bookingRoutes from "./routes/bookingRoutes";
import refundRoutes from "./routes/refundRoutes";
import landlordRoutes from "./routes/landlordRoutes";
import payoutRoutes from "./routes/payoutRoutes";
import supportRoutes from "./routes/supportRoutes";
import landlordSubscriptionRoutes from "./routes/landlordSubscriptionRoutes";
import accountRoutes from "./routes/accountRoutes";
import mfaRoutes from "./routes/mfaRoutes";
import depositClaimRoutes from "./routes/depositClaimRoutes";
import { enforceTotpDeadline } from "./middleware/totpDeadlineMiddleware";

// CONFIGURATIONS
dotenv.config();
const app = express();

// Trust the first proxy hop so req.ip and express-rate-limit see the real
// client IP when running behind ALB/CloudFront/nginx. Never set to `true`
// (would trust arbitrary X-Forwarded-For from the client).
app.set("trust proxy", 1);

// Compression — reduces payload size for slow networks
app.use(compression());

// Security middleware
app.use(helmet());
app.use(helmet.crossOriginResourcePolicy({ policy: "cross-origin" }));
app.use(morgan("common"));

// Paystack webhook requires the raw request body for HMAC verification.
// Mount raw body parser on that specific route BEFORE the global JSON parser.
import { paystackWebhook } from "./controllers/paymentControllers";
app.post("/payments/webhook", express.raw({ type: "application/json", limit: "1mb" }), paystackWebhook);

// Subscription webhook (manager + landlord plans) also needs the raw body for
// HMAC verification — same reasoning as /payments/webhook. Mount BEFORE the
// global JSON parser. (audit H-2)
import { subscriptionWebhook } from "./controllers/subscriptionControllers";
app.post("/subscriptions/webhook", express.raw({ type: "application/json", limit: "1mb" }), subscriptionWebhook);

// SES bounce/complaint webhook. SNS posts as text/plain; the controller does
// the JSON parse itself. Mounted before the global JSON parser so we get the
// raw text body. Auth is via ?secret= query param matched against
// SES_WEBHOOK_SECRET.
import { sesEventWebhook } from "./controllers/sesWebhookControllers";
app.post("/ses/webhook", express.text({ type: "*/*", limit: "256kb" }), sesEventWebhook);

// Global JSON parser — capped so a single request can't drown the server.
app.use(express.json({ limit: "1mb" }));
app.use(bodyParser.urlencoded({ extended: false, limit: "1mb" }));

// ─── SERVER-TO-SERVER ROUTES (before CORS) ──────────────────
// Callers here are not browsers and send no Origin header, which production
// CORS rejects. Like the payment webhooks above, they must be registered
// before the CORS middleware.

// Liveness — process is up. Used by the host's health check and uptime pingers.
app.get("/healthz", (req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
});

// Readiness — process can serve traffic (DB reachable). Returns 503 when not,
// so deploys/autoscalers don't route to an instance that can't reach Postgres.
app.get("/readyz", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ready" });
  } catch {
    res.status(503).json({ status: "not_ready" });
  }
});

// Smile Identity KYC result callback. Authenticated by Smile's signature,
// which the handler verifies in every environment.
import { handleSmileCallback } from "./controllers/verificationControllers";
const callbackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests, please try again later." },
});
app.post("/verification/callback", callbackLimiter, handleSmileCallback);

// CORS — restrict to known origins.
//
// ALLOWED_ORIGINS accepts both exact origins and `*.foo.com` suffix wildcards.
// Examples:
//   ALLOWED_ORIGINS=https://havyn.homes,https://*.havyn.homes,http://localhost:3000
// Wildcards match any single label in front of the suffix
// (https://admin.havyn.homes and https://admin-dev.havyn.homes both match
// `https://*.havyn.homes`). The scheme must match exactly.
const allowedOriginPatterns = (
  process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean)
    : ["http://localhost:3000"]
);

function originAllowed(origin: string): boolean {
  for (const pattern of allowedOriginPatterns) {
    if (pattern === origin) return true;
    // Wildcard: "https://*.example.com" matches "https://anything.example.com"
    // but not "https://example.com" (apex) or nested "https://a.b.example.com".
    const m = pattern.match(/^(https?:\/\/)\*\.(.+)$/);
    if (m) {
      const [, scheme, suffix] = m;
      if (origin.startsWith(scheme)) {
        const host = origin.slice(scheme.length);
        const dotSuffix = "." + suffix;
        if (host.endsWith(dotSuffix)) {
          const label = host.slice(0, host.length - dotSuffix.length);
          if (label && !label.includes(".")) return true;
        }
      }
    }
  }
  return false;
}

// Only advertise dev-bypass headers to the browser when the bypass is
// actually enabled in this environment.
const corsAllowedHeaders = [
  "Content-Type",
  "Authorization",
];
if (process.env.NODE_ENV === "development" && process.env.DEV_AUTH_BYPASS === "true") {
  corsAllowedHeaders.push("x-dev-user-id", "x-dev-user-role", "x-dev-auth-secret");
}

app.use(
  cors({
    origin: (origin, callback) => {
      // No Origin header: not a cross-site browser request (direct visits,
      // host health checks, uptime pingers, curl). CORS does not apply, so let
      // it through without CORS headers. This is not a security gap: non-browser
      // clients can forge any Origin anyway. Auth is enforced by bearer tokens,
      // and /admin/* additionally requires an allowed origin
      // (adminOriginMiddleware).
      if (!origin) {
        return callback(null, false);
      }
      if (originAllowed(origin)) {
        return callback(null, true);
      }
      // A browser on a site that is not allow-listed: refuse with a 403
      // rather than a 500, so it is not logged as a server fault.
      const err = new Error("Not allowed by CORS") as Error & { status: number };
      err.status = 403;
      return callback(err);
    },
    credentials: true,
    allowedHeaders: corsAllowedHeaders,
  })
);

// Rate limiting — generous default applied to ALL routes.
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 600, // room for real users on slow networks retrying
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests, please try again later." },
});

// Stricter limiter for endpoints where brute force / abuse is cheap:
// payment initiation, verification, AI proxy, account deletion, auth-sensitive
// mutations on user profiles.
const sensitiveLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many attempts, please try again later." },
});

// Tight limiter for brute-forceable secrets (6-digit TOTP). Keyed by IP — the
// default — since auth hasn't run yet at this point in the chain.
const totpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many verification attempts, please try again later." },
});

app.use(globalLimiter);
app.use("/payments/verify", sensitiveLimiter);
app.use("/verification", sensitiveLimiter);
app.use("/ai", sensitiveLimiter);
app.use("/account", sensitiveLimiter);
app.use("/mfa/verify", totpLimiter);
app.use("/mfa", sensitiveLimiter);
// Bank-account resolution oracle / Paystack proxy (audit HIGH-3).
app.use("/payouts/resolve-account", sensitiveLimiter);
app.use("/payouts/banks", sensitiveLimiter);
// Google Places proxy — each call is billed by Google, so cap per-IP usage to
// stop an authenticated user from running up the bill (audit M-5).
app.use("/places", sensitiveLimiter);

// Audit context — wraps every request in an AsyncLocalStorage scope so
// recordAudit() calls in controllers automatically pick up actor info
// (authId, IP, user agent) without it being passed manually.
app.use(auditContextMiddleware);

// ROUTES
app.get("/", (req, res) => {
  res.send("Havyn API is running");
});


app.use("/properties", propertyRoutes);

app.use("/applications", applicationRoutes);

app.use("/leases", leaseRoutes);
app.use("/leases", leaseRenewalRoutes);

app.use("/tenants", authMiddleware(["tenant"]), tenantRoutes);

// Agent search — accessible by landlords too (before manager auth gate)
import { searchManagers } from "./controllers/managerControllers";
app.get("/managers/search", authMiddleware(["manager", "landlord", "admin"]), searchManagers);

app.use("/managers", authMiddleware(["manager"]), enforceTotpDeadline, managerRoutes);

// Public admin-invite acceptance — unauthenticated by design (the invite
// token is the secret). Mounted before /admin so the auth middleware on
// /admin doesn't gate it.
import { acceptInvitation } from "./controllers/adminInvitationControllers";
app.post("/admin-invite/accept", sensitiveLimiter, acceptInvitation);

app.use("/admin", adminRoutes);

import opsRoutes from "./routes/opsRoutes";
app.use("/ops", opsRoutes);

app.use("/reports", reportRoutes);

app.use("/payments", paymentRoutes);

app.use("/reviews", reviewRoutes);

app.use("/messages", messageRoutes);

app.use("/notifications", notificationRoutes);

app.use("/ai", aiRoutes);

app.use("/maintenance", maintenanceRoutes);

app.use("/saved-searches", savedSearchRoutes);

app.use("/places", placesRoutes);

app.use("/subscriptions", subscriptionRoutes);
app.use("/landlord-subscriptions", landlordSubscriptionRoutes);

app.use("/analytics", analyticsRoutes);

app.use("/verification", verificationRoutes);
app.use("/appeals", appealRoutes);
app.use("/bookings", bookingRoutes);
app.use("/refunds", refundRoutes);
// Admin review of landlord ownership verifications. These live under the
// /landlords/* URL space (the client calls them there) but require the admin
// role, so they MUST be mounted before the landlord-only gate below — otherwise
// the landlord auth gate makes them unreachable.
import { getAllOwnershipVerifications, reviewOwnershipVerification } from "./controllers/landlordControllers";
import { requireAdminRole } from "./middleware/adminRoleMiddleware";
// Separation of duties: ownership/authority verification is a governance task,
// restricted to SuperAdmin/Admin. PropertyOps (day-to-day operations) is
// intentionally excluded — it must not vet ownership of the book it manages.
app.get(
  "/landlords/ownership-verifications/all",
  authMiddleware(["admin"]),
  requireAdminRole(["SuperAdmin", "Admin"]),
  getAllOwnershipVerifications
);
app.put(
  "/landlords/ownership-verifications/:id/review",
  authMiddleware(["admin"]),
  requireAdminRole(["SuperAdmin", "Admin"]),
  reviewOwnershipVerification
);

app.use("/landlords", authMiddleware(["landlord"]), enforceTotpDeadline, landlordRoutes);
app.use("/payouts", payoutRoutes);
app.use("/support", supportRoutes);
app.use("/account", accountRoutes);
app.use("/mfa", mfaRoutes);
app.use("/deposit-claims", depositClaimRoutes);

// 404 for unmatched routes, then the central error handler. Both MUST be the
// last middleware registered so they sit after every route.
app.use(notFoundHandler);
app.use(errorHandler);

// SERVER
const port = Number(process.env.PORT) || 3002;
const httpServer = createServer(app);
initSocket(httpServer);

// Fail closed on unsafe production configuration before we accept any traffic.
assertProductionEnv();

httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Server running on port ${port}`);

  // Background jobs (rent generation, overdue marking, payout retries) run
  // in-process. When scaled to >1 instance they would double-execute, so they
  // only start on the designated runner. Default true for single-instance and
  // local dev; set RUN_CRON_JOBS=false on all but one instance when scaling out.
  if (process.env.RUN_CRON_JOBS !== "false") {
    startCronJobs();
  } else {
    console.log("[cron] RUN_CRON_JOBS=false — background jobs disabled on this instance");
  }
});

// Graceful shutdown: stop accepting connections, let in-flight requests
// finish, then release the DB pool. Force-exit after 10s so a hung request
// can't block a deploy.
const shutdown = (signal: string) => {
  console.log(`[shutdown] ${signal} received — closing server`);
  httpServer.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
