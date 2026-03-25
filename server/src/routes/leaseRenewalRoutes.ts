import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { requestRenewal, processRenewal, getRenewalRequests } from "../controllers/leaseRenewalControllers";

const router = express.Router();

router.post("/:id/renew", authMiddleware(["tenant"]), requestRenewal);
router.put("/:id/renewal", authMiddleware(["manager"]), processRenewal);
router.get("/renewal-requests", authMiddleware(["manager"]), getRenewalRequests);

export default router;
