import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  createPayment,
  updatePaymentStatus,
  getOverduePayments,
  getManagedPropertyPayments,
  initiatePaystackPayment,
  verifyPaystackPayment,
  downloadPaymentReceipt,
  getFinancialActivity,
  downloadFinancialReceipt,
} from "../controllers/paymentControllers";

const router = express.Router();

// NOTE: /payments/webhook is mounted in index.ts BEFORE express.json() so that
// the raw request body is available for HMAC verification. Do not re-register
// it here.

// Verify payment after Paystack redirect. Authenticated so an attacker
// cannot probe references or force state mutations as an anonymous user.
router.get("/verify", authMiddleware(["tenant", "manager", "landlord", "admin"]), verifyPaystackPayment);

// Initiate Paystack payment for a payment record
router.post(
  "/:id/pay",
  authMiddleware(["tenant"]),
  initiatePaystackPayment
);

// Create a payment record (manager/landlord/admin only)
router.post(
  "/",
  authMiddleware(["manager", "landlord", "admin"]),
  createPayment
);

// Update payment metadata (manager/landlord/admin only)
router.put(
  "/:id",
  authMiddleware(["manager", "landlord", "admin"]),
  updatePaymentStatus
);

// Download payment receipt PDF
router.get(
  "/:id/receipt/pdf",
  authMiddleware(["tenant", "manager", "landlord"]),
  downloadPaymentReceipt
);

// Unified money timeline for the calling user
router.get(
  "/activity",
  authMiddleware(["tenant", "manager", "landlord", "admin"]),
  getFinancialActivity
);

// Receipt for an application fee or move-in invoice
router.get(
  "/receipt/:type/:refId",
  authMiddleware(["tenant", "manager", "landlord", "admin"]),
  downloadFinancialReceipt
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
