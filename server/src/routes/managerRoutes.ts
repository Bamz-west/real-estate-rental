import express from "express";
import multer from "multer";

import {
  getManager,
  createManager,
  updateManager,
  getManagerProperties,
  uploadProfileImage,
  submitVerificationDoc,
  uploadSignature,
  getSignature,
  getManagerAnalytics,
  uploadAgencyLogo,
  submitOwnershipDocument,
  getMyOwnershipDocuments,
} from "../controllers/managerControllers";
import {
  validateBody,
  createManagerSchema,
  updateManagerSchema,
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

router.post("/", validateBody(createManagerSchema), createManager);

// Static route must precede "/:cognitoId" so it isn't captured as a param.
// Scoped to the authenticated manager (req.user.id), no cognitoId needed.
router.get("/analytics", getManagerAnalytics);

router.get("/:cognitoId", requireSelf(), getManager);
router.put("/:cognitoId", requireSelf(), validateBody(updateManagerSchema), updateManager);
router.get("/:cognitoId/properties", requireSelf(), getManagerProperties);
router.post("/:cognitoId/profile-image", requireSelf(), upload.single("profileImage"), uploadProfileImage);
router.post("/:cognitoId/agency-logo", requireSelf(), upload.single("agencyLogo"), uploadAgencyLogo);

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

router.post("/:cognitoId/verification-doc", requireSelf(), docUpload.single("verificationDoc"), submitVerificationDoc);

// Ownership / authority-to-let documents (scoped to req.user, no cognitoId).
// Paths are multi-segment so they never collide with "/:cognitoId".
router.post("/ownership-document", docUpload.single("document"), submitOwnershipDocument);
router.get("/ownership-documents/my", getMyOwnershipDocuments);

router.post("/:cognitoId/signature", requireSelf(), upload.single("signature"), uploadSignature);
router.get("/:cognitoId/signature", requireSelf(), getSignature);

export default router;
