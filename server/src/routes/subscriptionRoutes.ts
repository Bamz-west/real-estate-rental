import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  getPlans,
  getMySubscription,
  subscribe,
  verifySubscription,
  cancelSubscription,
  adminUpdateSubscription,
  getSubscriptionAnalytics,
} from "../controllers/subscriptionControllers";

const router = express.Router();

// Public
router.get("/plans", getPlans);

// NOTE: POST /subscriptions/webhook is mounted in index.ts BEFORE the global
// JSON parser so the raw body is available for HMAC verification (audit H-2).
// Do not re-register it here — that would shadow it with a JSON-parsed body.

// Manager routes
router.get("/my", authMiddleware(["manager"]), getMySubscription);
router.post("/subscribe", authMiddleware(["manager"]), subscribe);
router.get("/verify", authMiddleware(["manager"]), verifySubscription);
router.post("/cancel", authMiddleware(["manager"]), cancelSubscription);

// Admin routes
router.get("/admin/analytics", authMiddleware(["admin"]), getSubscriptionAnalytics);
router.put("/admin/:managerCognitoId", authMiddleware(["admin"]), adminUpdateSubscription);

export default router;
