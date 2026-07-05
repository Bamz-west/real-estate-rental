import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { adminOriginMiddleware } from "../middleware/adminOriginMiddleware";
import { requireActiveAdminSession } from "../middleware/adminSessionMiddleware";
import { requirePropertyOps, requireAdminRole } from "../middleware/adminRoleMiddleware";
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
  getOpsAgents,
  assignOpsLandlord,
  opsReviewLeaseTermination,
  opsReleaseLeaseUnit,
  opsDownloadLeasePdf,
  opsGetLeasePayments,
  getOpsSearch,
  opsBulkCountersignLeases,
  opsBulkProcessRenewals,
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
// Global jump search for the command bar (scoped to the requester's book).
router.get("/search", getOpsSearch);
// Portfolio assignment — restricted to SuperAdmin/Admin (PropertyOps can't
// reassign their own book). Must precede the parameterized landlord routes.
router.get("/agents", requireAdminRole(["SuperAdmin", "Admin"]), getOpsAgents);
router.put(
  "/landlords/:cognitoId/assignment",
  requireAdminRole(["SuperAdmin", "Admin"]),
  assignOpsLandlord
);
router.get("/landlords", getOpsLandlords);
router.get("/landlords/:cognitoId", getOpsLandlord);
router.get("/properties", getOpsProperties);
router.get("/properties/:id", getOpsProperty);
router.get("/applications", getOpsApplications);
router.get("/leases", getOpsLeases);
// Bulk countersign — must precede "/leases/:id/*" so "bulk-countersign" isn't
// captured as an :id.
router.post("/leases/bulk-countersign", opsBulkCountersignLeases);
router.post("/leases/:id/countersign", opsCountersignLease);
// Lease lifecycle, scoped to the agent's assigned book (see opsControllers).
router.put("/leases/:id/terminate-review", opsReviewLeaseTermination);
router.post("/leases/:id/release-unit", opsReleaseLeaseUnit);
router.get("/leases/:id/pdf", opsDownloadLeasePdf);
router.get("/leases/:id/payments", opsGetLeasePayments);
router.get("/renewals", getOpsRenewals);
router.post("/renewals/bulk", opsBulkProcessRenewals);
router.put("/renewals/:id", processRenewal);
router.get("/maintenance", getOpsMaintenance);
router.put("/maintenance/:id", updateMaintenanceStatus);
router.get("/bookings", getOpsBookings);
router.post("/bookings/:id/confirm", confirmBooking);

export default router;
