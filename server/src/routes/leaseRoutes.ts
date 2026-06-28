import express from "express";

import {
  acceptLease,
  counterSignLease,
  getLeasePayments,
  getLeases,
  getMyLeases,
  requestLeaseTermination,
  reviewLeaseTermination,
  releaseLeaseUnit,
} from "../controllers/leaseControllers";
import { downloadLeasePdf } from "../controllers/leasePdfControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

router.get("/", authMiddleware(["manager", "tenant"]), getLeases);
router.get("/my-leases", authMiddleware(["tenant"]), getMyLeases);

router.post("/:id/accept", authMiddleware(["tenant"]), acceptLease);
router.post("/:id/countersign", authMiddleware(["manager", "landlord"]), counterSignLease);
router.get("/:id/pdf", authMiddleware(["manager", "tenant", "landlord", "admin"]), downloadLeasePdf);
router.get("/:id/payments", authMiddleware(["manager", "tenant", "landlord", "admin"]), getLeasePayments);

// Termination lifecycle: tenant requests, owner approves or rejects;
// release-unit performs a partial (single-unit) cancellation amendment.
// NOTE: Havyn ops (admin) does NOT use these routes — it goes through the
// per-agent-scoped /ops/leases/:id/* endpoints so an agent can only act within
// their assigned book. The controllers still accept admin (the /ops wrappers
// delegate to them), but the unscoped /leases admin path is intentionally closed.
router.post("/:id/terminate-request", authMiddleware(["tenant"]), requestLeaseTermination);
router.put("/:id/terminate-review", authMiddleware(["manager", "landlord"]), reviewLeaseTermination);
router.post("/:id/release-unit", authMiddleware(["manager", "landlord"]), releaseLeaseUnit);


export default router;