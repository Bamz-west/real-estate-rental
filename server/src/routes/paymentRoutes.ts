import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  createPayment,
  updatePaymentStatus,
  getOverduePayments,
  initiatePaystackPayment,
  verifyPaystackPayment,
  paystackWebhook,
} from "../controllers/paymentControllers";

const router = express.Router();

// Paystack webhook — no auth (verified via signature)
router.post("/webhook", paystackWebhook);

// Verify payment after Paystack redirect
router.get("/verify", verifyPaystackPayment);

// Initiate Paystack payment for a payment record
router.post(
  "/:id/pay",
  authMiddleware(["tenant"]),
  initiatePaystackPayment
);

// Create a payment record
router.post(
  "/",
  authMiddleware(["manager", "tenant"]),
  createPayment
);

// Update payment status
router.put(
  "/:id",
  authMiddleware(["manager", "tenant"]),
  updatePaymentStatus
);

// Get overdue payments
router.get(
  "/overdue",
  authMiddleware(["manager", "admin"]),
  getOverduePayments
);

export default router;
