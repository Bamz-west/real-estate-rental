import express from "express";
import multer from "multer";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  createMaintenanceRequest,
  getMyMaintenanceRequests,
  getManagerMaintenanceRequests,
  getPropertyMaintenanceRequests,
  updateMaintenanceStatus,
} from "../controllers/maintenanceControllers";

// Tenants attach photos of the issue (leak, damage, etc.) so ops/managers can
// triage without a site visit. Images only — smaller cap than property uploads.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max per file
    files: 5,
  },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

const router = express.Router();

router.post("/", authMiddleware(["tenant"]), upload.array("photos", 5), createMaintenanceRequest);
router.get("/my-requests", authMiddleware(["tenant"]), getMyMaintenanceRequests);
router.get("/manager-requests", authMiddleware(["manager"]), getManagerMaintenanceRequests);
router.get("/property/:propertyId", authMiddleware(["manager"]), getPropertyMaintenanceRequests);
router.put("/:id", authMiddleware(["manager"]), updateMaintenanceStatus);

export default router;
