import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { adminOriginMiddleware } from "../middleware/adminOriginMiddleware";
import { requireActiveAdminSession } from "../middleware/adminSessionMiddleware";
import { requirePropertyOps } from "../middleware/adminRoleMiddleware";
import {
  getOpsApplications,
  getOpsSummary,
  getOpsLeases,
  opsCountersignLease,
  getOpsMaintenance,
  getOpsRenewals,
  getOpsBookings,
  getOpsProperties,
  getOpsProperty,
  getOpsLandlords,
  getOpsLandlord,
} from "../controllers/opsControllers";
import { updateMaintenanceStatus } from "../controllers/maintenanceControllers";
import { confirmBooking } from "../controllers/bookingControllers";
import { processRenewal } from "../controllers/leaseRenewalControllers";

// Havyn Ops Console — same secure admin shell (origin + auth + active session)
// but scoped to the PropertyOps role and to Havyn-managed properties.
const router = express.Router();

router.use(adminOriginMiddleware);
router.use(authMiddleware(["admin"]));
router.use(requireActiveAdminSession);
router.use(requirePropertyOps());

router.get("/summary", getOpsSummary);
router.get("/landlords", getOpsLandlords);
router.get("/landlords/:cognitoId", getOpsLandlord);
router.get("/properties", getOpsProperties);
router.get("/properties/:id", getOpsProperty);
router.get("/applications", getOpsApplications);
router.get("/leases", getOpsLeases);
router.post("/leases/:id/countersign", opsCountersignLease);
router.get("/renewals", getOpsRenewals);
router.put("/renewals/:id", processRenewal);
router.get("/maintenance", getOpsMaintenance);
router.put("/maintenance/:id", updateMaintenanceStatus);
router.get("/bookings", getOpsBookings);
router.post("/bookings/:id/confirm", confirmBooking);

export default router;
