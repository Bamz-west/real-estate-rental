import express from "express";
import multer from "multer";
import {
  getLandlord,
  createLandlord,
  updateLandlord,
  uploadProfileImage,
  submitVerificationDoc,
  getLandlordProperties,
  assignAgent,
  removeAgent,
  getLandlordAnalytics,
  submitOwnershipVerification,
  getMyOwnershipVerifications,
  reviewOwnershipVerification,
  getAllOwnershipVerifications,
  uploadManagementAgreement,
  uploadSignature,
  getSignature,
} from "../controllers/landlordControllers";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  validateBody,
  createLandlordSchema,
  updateLandlordSchema,
} from "../lib/validations";

const router = express.Router();

const storage = multer.memoryStorage();
const imageUpload = multer({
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

const docUpload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "application/pdf",
    ];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only images (JPEG, PNG, WebP) and PDF files are allowed"));
    }
  },
});

// ─── Landlord CRUD ──────────────────────────────────────────
router.post("/", validateBody(createLandlordSchema), createLandlord);
router.get("/:cognitoId", getLandlord);
router.put("/:cognitoId", validateBody(updateLandlordSchema), updateLandlord);
router.post(
  "/:cognitoId/profile-image",
  imageUpload.single("profileImage"),
  uploadProfileImage
);
router.post(
  "/:cognitoId/verification-doc",
  docUpload.single("verificationDoc"),
  submitVerificationDoc
);
router.get("/:cognitoId/properties", getLandlordProperties);

// ─── Signature ──────────────────────────────────────────────
router.post(
  "/:cognitoId/signature",
  imageUpload.single("signature"),
  uploadSignature
);
router.get("/:cognitoId/signature", getSignature);

// ─── Agent Assignment ───────────────────────────────────────
router.post("/assign-agent", assignAgent);
router.post("/remove-agent", removeAgent);

// ─── Analytics ──────────────────────────────────────────────
router.get("/analytics", getLandlordAnalytics);

// ─── Ownership Verification (Landlord) ──────────────────────
router.post(
  "/ownership-verification",
  docUpload.single("document"),
  submitOwnershipVerification
);
router.get("/ownership-verifications/my", getMyOwnershipVerifications);

// ─── Management Agreement Upload ────────────────────────────
router.post(
  "/management-agreement",
  docUpload.single("document"),
  uploadManagementAgreement
);

// ─── Ownership Verification (Admin) ─────────────────────────
router.get(
  "/ownership-verifications/all",
  authMiddleware(["admin"]),
  getAllOwnershipVerifications
);
router.put(
  "/ownership-verifications/:id/review",
  authMiddleware(["admin"]),
  reviewOwnershipVerification
);

export default router;
