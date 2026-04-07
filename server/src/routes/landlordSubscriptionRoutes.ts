import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  getLandlordPlans,
  getMyLandlordSubscription,
  landlordSubscribe,
  verifyLandlordSubscription,
  cancelLandlordSubscription,
  adminUpdateLandlordSubscription,
  getLandlordSubscriptionAnalytics,
} from "../controllers/landlordSubscriptionControllers";

const router = express.Router();

// Public
router.get("/plans", getLandlordPlans);

// Landlord auth
router.get("/my", authMiddleware(["landlord"]), getMyLandlordSubscription);
router.post("/subscribe", authMiddleware(["landlord"]), landlordSubscribe);
router.get("/verify", authMiddleware(["landlord"]), verifyLandlordSubscription);
router.post("/cancel", authMiddleware(["landlord"]), cancelLandlordSubscription);

// Admin auth
router.get("/admin/analytics", authMiddleware(["admin"]), getLandlordSubscriptionAnalytics);
router.put("/admin/:landlordCognitoId", authMiddleware(["admin"]), adminUpdateLandlordSubscription);

export default router;
