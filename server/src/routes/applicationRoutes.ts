import express from "express";

import { authMiddleware } from "../middleware/authMiddleware";
import { requireTenantProfileComplete } from "../middleware/verificationMiddleware";
import {
  createApplication,
  listApplications,
  updateApplication,
  updateApplicationStatus,
  withdrawApplication,
  resubmitApplication,
  payApplicationFee,
  verifyApplicationFee,
} from "../controllers/applicationControllers";
import {
  validateBody,
  createApplicationSchema,
  updateApplicationStatusSchema,
} from "../lib/validations";

const router = express.Router();

router.post(
  "/",
  authMiddleware(["tenant"]),
  requireTenantProfileComplete,
  validateBody(createApplicationSchema),
  createApplication
);

router.put(
  "/:id/status",
  authMiddleware(["manager", "landlord", "admin"]),
  validateBody(updateApplicationStatusSchema),
  updateApplicationStatus
);

router.get("/", authMiddleware(["manager", "landlord", "tenant", "admin"]), listApplications);
router.get("/verify-fee", authMiddleware(["tenant"]), verifyApplicationFee);
router.post("/:id/pay-fee", authMiddleware(["tenant"]), payApplicationFee);

router.put(
  "/:id",
  authMiddleware(["tenant"]),
  updateApplication
);

router.put(
  "/:id/resubmit",
  authMiddleware(["tenant"]),
  resubmitApplication
);

router.delete(
  "/:id",
  authMiddleware(["tenant"]),
  withdrawApplication
);

export default router;
