import express from "express";
import multer from "multer";

import {
  getTenant,
  createTenant,
  updateTenant,
  getCurrentResidences,
  addFavoriteProperty,
  removeFavoriteProperty,
  uploadProfileImage,
  submitVerificationDoc,
  uploadSignature,
  getSignature,
} from "../controllers/tenantControllers";
import {
  validateBody,
  createTenantSchema,
  updateTenantSchema,
} from "../lib/validations";
import { requireSelf } from "../middleware/authMiddleware";

const router = express.Router();

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/") && file.mimetype !== "image/svg+xml") {
      cb(null, true);
    } else {
      cb(new Error("Only raster image files are allowed"));
    }
  },
});

// createTenant is invoked during signup before the DB record exists.
// The auth token's sub must still match the cognitoId in the body.
router.post("/", validateBody(createTenantSchema), createTenant);

// All other tenant-scoped routes require the authenticated user to match :cognitoId
// (or be an admin).
router.get("/:cognitoId", requireSelf(), getTenant);
router.put("/:cognitoId", requireSelf(), validateBody(updateTenantSchema), updateTenant);
router.get("/:cognitoId/current-residences", requireSelf(), getCurrentResidences);
router.post("/:cognitoId/profile-image", requireSelf(), upload.single("profileImage"), uploadProfileImage);

const docUpload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only images (JPEG, PNG, WebP) and PDF files are allowed"));
    }
  },
});

router.post(
  "/:cognitoId/verification-doc",
  requireSelf(),
  docUpload.single("verificationDoc"),
  submitVerificationDoc
);

router.post("/:cognitoId/signature", requireSelf(), upload.single("signature"), uploadSignature);
router.get("/:cognitoId/signature", requireSelf(), getSignature);

router.post("/:cognitoId/favorites/:propertyId", requireSelf(), addFavoriteProperty);
router.delete("/:cognitoId/favorites/:propertyId", requireSelf(), removeFavoriteProperty);

export default router;
