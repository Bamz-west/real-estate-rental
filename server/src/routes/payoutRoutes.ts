import express from "express";
import {
  getBanks,
  resolveAccount,
  savePayoutAccount,
  getMyPayoutAccount,
  configurePropertySplit,
  getPropertySplit,
  generateMoveInInvoice,
  getMoveInInvoice,
  getMyInvoices,
  payMoveInInvoice,
  verifyMoveInPayment,
  holdDeposit,
  releaseDeposit,
  getEscrowHolds,
  getPayouts,
  triggerPayout,
  getEarningsSummary,
  getAllPayouts,
  retryPayoutEndpoint,
  bulkTriggerPayouts,
  getPayoutBreakdown,
} from "../controllers/payoutControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

// ─── Bank lookups (authenticated) ───────────────────────────
// Audit HIGH-3: these proxy Paystack. resolve-account is an account-name
// resolution oracle (KYC-adjacent data) and both burn Paystack quota, so they
// must not be anonymous. Restrict to roles that legitimately set up payouts.
router.get("/banks", authMiddleware(["manager", "landlord", "admin"]), getBanks);
router.get("/resolve-account", authMiddleware(["manager", "landlord", "admin"]), resolveAccount);

// ─── Payout account (agents/landlords) ──────────────────────
router.post(
  "/account",
  authMiddleware(["manager", "landlord"]),
  savePayoutAccount
);
router.get(
  "/account/me",
  authMiddleware(["manager", "landlord"]),
  getMyPayoutAccount
);

// ─── Earnings (agents/landlords) ────────────────────────────
router.get(
  "/earnings",
  authMiddleware(["manager", "landlord"]),
  getEarningsSummary
);
router.get(
  "/my",
  authMiddleware(["manager", "landlord", "admin"]),
  getPayouts
);

// ─── Payment splits (admin/manager/landlord) ───────────────
router.post(
  "/splits",
  authMiddleware(["admin", "manager", "landlord"]),
  configurePropertySplit
);
router.get(
  "/splits/:propertyId",
  authMiddleware(["admin", "manager", "landlord"]),
  getPropertySplit
);

// ─── Move-in invoices ───────────────────────────────────────
router.post(
  "/invoices",
  authMiddleware(["admin", "manager"]),
  generateMoveInInvoice
);
router.get(
  "/invoices/my",
  authMiddleware(["tenant"]),
  getMyInvoices
);
router.get(
  "/invoices/verify-movein",
  authMiddleware(["tenant"]),
  verifyMoveInPayment
);
router.post(
  "/invoices/:id/pay",
  authMiddleware(["tenant"]),
  payMoveInInvoice
);
router.get(
  "/invoices/:leaseId",
  authMiddleware(["tenant", "manager", "admin"]),
  getMoveInInvoice
);

// ─── Escrow ─────────────────────────────────────────────────
router.post(
  "/escrow",
  authMiddleware(["admin", "manager"]),
  holdDeposit
);
router.put(
  "/escrow/:id/release",
  authMiddleware(["admin"]),
  releaseDeposit
);
router.get(
  "/escrow",
  authMiddleware(["tenant", "manager", "admin"]),
  getEscrowHolds
);

// ─── Admin payout management ────────────────────────────────
router.get(
  "/all",
  authMiddleware(["admin"]),
  getAllPayouts
);
router.post(
  "/bulk-trigger",
  authMiddleware(["admin"]),
  bulkTriggerPayouts
);
router.post(
  "/:id/retry",
  authMiddleware(["admin"]),
  retryPayoutEndpoint
);
router.post(
  "/:id/trigger",
  authMiddleware(["admin"]),
  triggerPayout
);

// ─── Payout breakdown (agents/landlords) ────────────────────
router.get(
  "/breakdown",
  authMiddleware(["manager", "landlord"]),
  getPayoutBreakdown
);

export default router;
