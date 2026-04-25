import express from "express";

import { acceptLease, counterSignLease, getLeasePayments, getLeases, getMyLeases } from "../controllers/leaseControllers";
import { downloadLeasePdf } from "../controllers/leasePdfControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

router.get("/", authMiddleware(["manager", "tenant"]), getLeases);
router.get("/my-leases", authMiddleware(["tenant"]), getMyLeases);

router.post("/:id/accept", authMiddleware(["tenant"]), acceptLease);
router.post("/:id/countersign", authMiddleware(["manager", "landlord"]), counterSignLease);
router.get("/:id/pdf", authMiddleware(["manager", "tenant", "landlord"]), downloadLeasePdf);
router.get("/:id/payments", authMiddleware(["manager", "tenant", "landlord"]), getLeasePayments);


export default router;