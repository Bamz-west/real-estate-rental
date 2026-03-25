import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  getPlans,
  getMySubscription,
  subscribe,
  verifySubscription,
  cancelSubscription,
  subscriptionWebhook,
  adminUpdateSubscription,
  getSubscriptionAnalytics,
} from "../controllers/subscriptionControllers";

const router = express.Router();

// Public
router.get("/plans", getPlans);

// Webhook — no auth, verified by Paystack signature
router.post("/webhook", subscriptionWebhook);

// Manager routes
router.get("/my", authMiddleware(["manager"]), getMySubscription);
router.post("/subscribe", authMiddleware(["manager"]), subscribe);
router.get("/verify", authMiddleware(["manager"]), verifySubscription);
router.post("/cancel", authMiddleware(["manager"]), cancelSubscription);

// Admin routes
router.get("/admin/analytics", authMiddleware(["admin"]), getSubscriptionAnalytics);
router.put("/admin/:managerCognitoId", authMiddleware(["admin"]), adminUpdateSubscription);

export default router;
