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

// CONFIGURATIONS
dotenv.config();
const app = express();

// Compression — reduces payload size for slow networks
app.use(compression());

// Security middleware
app.use(express.json());
app.use(helmet());
app.use(helmet.crossOriginResourcePolicy({ policy: "cross-origin" }));
app.use(morgan("common"));
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: false }));

// CORS — restrict to known origins
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map(origin => origin.trim())
  : ["http://localhost:3000"];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, curl, server-to-server)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "x-dev-user-id",
      "x-dev-user-role",
    ],
  })
);

// Rate limiting — general API
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many requests, please try again later." },
});

// Stricter rate limit for auth-sensitive routes
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many authentication attempts, please try again later." },
});

// Apply rate limiting
app.use("/api", apiLimiter);
app.use("/tenants", authLimiter);
app.use("/managers", authLimiter);
app.use("/landlords", authLimiter);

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

app.use("/managers", authMiddleware(["manager"]), managerRoutes);

app.use("/admin", adminRoutes);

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
app.use("/landlords", authMiddleware(["landlord"]), landlordRoutes);
app.use("/payouts", payoutRoutes);
app.use("/support", supportRoutes);
app.use("/account", accountRoutes);

// SERVER
const port = Number(process.env.PORT) || 3002;
const httpServer = createServer(app);
initSocket(httpServer);

httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Server running on port ${port}`);
  startCronJobs();
});
