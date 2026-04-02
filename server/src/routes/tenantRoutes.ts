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

const router = express.Router();

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed"));
    }
  },
});

router.get("/:cognitoId", getTenant);

router.put("/:cognitoId", validateBody(updateTenantSchema), updateTenant);

router.get("/:cognitoId/current-residences", getCurrentResidences);

router.post("/", validateBody(createTenantSchema), createTenant);

router.post("/:cognitoId/profile-image", upload.single("profileImage"), uploadProfileImage);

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

router.post("/:cognitoId/verification-doc", docUpload.single("verificationDoc"), submitVerificationDoc);

router.post("/:cognitoId/signature", upload.single("signature"), uploadSignature);
router.get("/:cognitoId/signature", getSignature);

router.post("/:cognitoId/favorites/:propertyId", addFavoriteProperty);

router.delete("/:cognitoId/favorites/:propertyId", removeFavoriteProperty);

export default router;
