import express from "express";

import {
  getProperties,
  getProperty,
  createProperty,
  updateProperty,
  deleteProperty,
  submitForReview,
  uploadDocuments,
  promoteProperty,
  getFeaturedProperties,
  getCityStats,
  getLeaseClauses,
  updateLeaseClauses,
} from "../controllers/propertyControllers";
import { getPropertyLeases, getPropertyPayments } from "../controllers/leaseControllers";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireManagerProfileComplete, requireProfileComplete } from "../middleware/verificationMiddleware";
import { validateQuery, getPropertiesQuerySchema } from "../lib/validations";
import multer from "multer";

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB max per file
    files: 10, // max 10 files
  },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/") || file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

const router = express.Router();

router.get("/featured", getFeaturedProperties);
router.get("/city-stats", getCityStats);
router.get("/", validateQuery(getPropertiesQuerySchema), getProperties);

router.get("/:id", getProperty);
router.get("/:propertyId/leases", authMiddleware(["manager"]), getPropertyLeases);
router.get("/:propertyId/payments", authMiddleware(["manager", "landlord", "admin"]), getPropertyPayments);

// Lease-agreement clause customization (owner manager/landlord or admin)
router.get("/:id/lease-clauses", authMiddleware(["manager", "landlord", "admin"]), getLeaseClauses);
router.put("/:id/lease-clauses", authMiddleware(["manager", "landlord", "admin"]), updateLeaseClauses);

router.post(
  "/",
  authMiddleware(["manager", "landlord"]),
  requireProfileComplete,
  upload.array("photos"),
  createProperty
);

router.put(
  "/:id",
  authMiddleware(["manager", "landlord"]),
  updateProperty
);

router.put(
  "/:id/submit",
  authMiddleware(["manager", "landlord"]),
  requireProfileComplete,
  submitForReview
);

router.post(
  "/:id/documents",
  authMiddleware(["manager", "landlord"]),
  upload.array("documents"),
  uploadDocuments
);

router.post(
  "/:id/promote",
  authMiddleware(["manager", "landlord"]),
  promoteProperty
);

router.delete(
  "/:id",
  authMiddleware(["manager"]),
  deleteProperty
);

export default router;
