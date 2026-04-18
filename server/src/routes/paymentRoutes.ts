import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  createPayment,
  updatePaymentStatus,
  getOverduePayments,
  getManagedPropertyPayments,
  initiatePaystackPayment,
  verifyPaystackPayment,
  paystackWebhook,
  downloadPaymentReceipt,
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

// Download payment receipt PDF
router.get(
  "/:id/receipt/pdf",
  authMiddleware(["tenant", "manager", "landlord"]),
  downloadPaymentReceipt
);

// Get all tenant payments for manager's properties
router.get(
  "/managed",
  authMiddleware(["manager", "landlord"]),
  getManagedPropertyPayments
);

// Get overdue payments
router.get(
  "/overdue",
  authMiddleware(["manager", "admin"]),
  getOverduePayments
);

export default router;
