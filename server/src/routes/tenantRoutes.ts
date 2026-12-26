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
// The auth token's sub must still match the authId in the body.
router.post("/", validateBody(createTenantSchema), createTenant);

// All other tenant-scoped routes require the authenticated user to match :authId
// (or be an admin).
router.get("/:authId", requireSelf(), getTenant);
router.put("/:authId", requireSelf(), validateBody(updateTenantSchema), updateTenant);
router.get("/:authId/current-residences", requireSelf(), getCurrentResidences);
router.post("/:authId/profile-image", requireSelf(), upload.single("profileImage"), uploadProfileImage);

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
  "/:authId/verification-doc",
  requireSelf(),
  docUpload.single("verificationDoc"),
  submitVerificationDoc
);

router.post("/:authId/signature", requireSelf(), upload.single("signature"), uploadSignature);
router.get("/:authId/signature", requireSelf(), getSignature);

router.post("/:authId/favorites/:propertyId", requireSelf(), addFavoriteProperty);
router.delete("/:authId/favorites/:propertyId", requireSelf(), removeFavoriteProperty);

export default router;
