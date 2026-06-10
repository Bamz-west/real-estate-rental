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

// SES bounce/complaint webhook. SNS posts as text/plain; the controller does
// the JSON parse itself. Mounted before the global JSON parser so we get the
// raw text body. Auth is via ?secret= query param matched against
// SES_WEBHOOK_SECRET.
import { sesEventWebhook } from "./controllers/sesWebhookControllers";
app.post("/ses/webhook", express.text({ type: "*/*", limit: "256kb" }), sesEventWebhook);

// Global JSON parser — capped so a single request can't drown the server.
app.use(express.json({ limit: "1mb" }));
app.use(bodyParser.urlencoded({ extended: false, limit: "1mb" }));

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
      // Allow no-origin requests only in development (curl/server-to-server
      // helpers). In production, require an origin that matches the allow-list.
      if (!origin) {
        if (process.env.NODE_ENV !== "production") return callback(null, true);
        return callback(new Error("Not allowed by CORS"));
      }
      if (originAllowed(origin)) {
        return callback(null, true);
      }
      return callback(new Error("Not allowed by CORS"));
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

app.use(globalLimiter);
app.use("/payments/verify", sensitiveLimiter);
app.use("/verification", sensitiveLimiter);
app.use("/ai", sensitiveLimiter);
app.use("/account", sensitiveLimiter);
app.use("/mfa", sensitiveLimiter);

// Audit context — wraps every request in an AsyncLocalStorage scope so
// recordAudit() calls in controllers automatically pick up actor info
// (cognitoId, IP, user agent) without it being passed manually.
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
app.use("/landlords", authMiddleware(["landlord"]), enforceTotpDeadline, landlordRoutes);
app.use("/payouts", payoutRoutes);
app.use("/support", supportRoutes);
app.use("/account", accountRoutes);
app.use("/mfa", mfaRoutes);
app.use("/deposit-claims", depositClaimRoutes);

// SERVER
const port = Number(process.env.PORT) || 3002;
const httpServer = createServer(app);
initSocket(httpServer);

httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Server running on port ${port}`);
  startCronJobs();
});
