import express from "express";

import { acceptLease, getLeasePayments, getLeases, getMyLeases } from "../controllers/leaseControllers";
import { downloadLeasePdf } from "../controllers/leasePdfControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

router.get("/", authMiddleware(["manager", "tenant"]), getLeases);
router.get("/my-leases", authMiddleware(["tenant"]), getMyLeases);

router.post("/:id/accept", authMiddleware(["tenant"]), acceptLease);
router.get("/:id/pdf", authMiddleware(["manager", "tenant"]), downloadLeasePdf);
router.get("/:id/payments", authMiddleware(["manager", "tenant"]), getLeasePayments);


export default router;