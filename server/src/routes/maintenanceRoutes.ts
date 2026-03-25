import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  createMaintenanceRequest,
  getMyMaintenanceRequests,
  getManagerMaintenanceRequests,
  getPropertyMaintenanceRequests,
  updateMaintenanceStatus,
} from "../controllers/maintenanceControllers";

const router = express.Router();

router.post("/", authMiddleware(["tenant"]), createMaintenanceRequest);
router.get("/my-requests", authMiddleware(["tenant"]), getMyMaintenanceRequests);
router.get("/manager-requests", authMiddleware(["manager"]), getManagerMaintenanceRequests);
router.get("/property/:propertyId", authMiddleware(["manager"]), getPropertyMaintenanceRequests);
router.put("/:id", authMiddleware(["manager"]), updateMaintenanceStatus);

export default router;
