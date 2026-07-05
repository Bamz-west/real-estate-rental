import express from "express";
import {
  requestRefund,
  getMyRefunds,
  getAllRefunds,
  reviewRefund,
  processRefund,
} from "../controllers/refundControllers";
import { authMiddleware } from "../middleware/authMiddleware";
import { adminOriginMiddleware } from "../middleware/adminOriginMiddleware";
import { requireActiveAdminSession } from "../middleware/adminSessionMiddleware";
import { requireFinanceAdmin } from "../middleware/adminRoleMiddleware";

const router = express.Router();

// Tenant
router.post("/", authMiddleware(["tenant"]), requestRefund);
router.get("/my", authMiddleware(["tenant"]), getMyRefunds);

// Admin — refunds move real money, so gate to the finance tier and run them
// through the same admin shell (origin + active session) as the rest of the
// admin surface. Previously any admin role could review/process refunds.
const adminRefund = [
  adminOriginMiddleware,
  authMiddleware(["admin"]),
  requireActiveAdminSession,
  requireFinanceAdmin(),
];
router.get("/", ...adminRefund, getAllRefunds);
router.put("/:id/review", ...adminRefund, reviewRefund);
router.put("/:id/process", ...adminRefund, processRefund);

export default router;
