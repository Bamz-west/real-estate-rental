import express from "express";
import {
  requestRefund,
  getMyRefunds,
  getAllRefunds,
  reviewRefund,
  processRefund,
} from "../controllers/refundControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

// Tenant
router.post("/", authMiddleware(["tenant"]), requestRefund);
router.get("/my", authMiddleware(["tenant"]), getMyRefunds);

// Admin
router.get("/", authMiddleware(["admin"]), getAllRefunds);
router.put("/:id/review", authMiddleware(["admin"]), reviewRefund);
router.put("/:id/process", authMiddleware(["admin"]), processRefund);

export default router;
