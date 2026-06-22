import express from "express";
import multer from "multer";
import {
  getLandlord,
  createLandlord,
  updateLandlord,
  uploadProfileImage,
  submitVerificationDoc,
  getLandlordProperties,
  getLandlordPropertyOverview,
  assignAgent,
  removeAgent,
  getLandlordAnalytics,
  submitOwnershipVerification,
  getMyOwnershipVerifications,
  uploadManagementAgreement,
  uploadSignature,
  getSignature,
} from "../controllers/landlordControllers";
import { requireSelf } from "../middleware/authMiddleware";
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
    if (file.mimetype.startsWith("image/") && file.mimetype !== "image/svg+xml") {
      cb(null, true);
    } else {
      cb(new Error("Only raster image files are allowed"));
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

router.post("/", validateBody(createLandlordSchema), createLandlord);

// Static routes MUST precede "/:cognitoId" so they aren't captured as a param.
// Scoped to the authenticated landlord (req.user.id) — no cognitoId needed.
router.get("/analytics", getLandlordAnalytics);

router.get("/:cognitoId", requireSelf(), getLandlord);
router.put("/:cognitoId", requireSelf(), validateBody(updateLandlordSchema), updateLandlord);
router.post("/:cognitoId/profile-image", requireSelf(), imageUpload.single("profileImage"), uploadProfileImage);
router.post("/:cognitoId/verification-doc", requireSelf(), docUpload.single("verificationDoc"), submitVerificationDoc);
router.get("/:cognitoId/properties", requireSelf(), getLandlordProperties);
router.get("/:cognitoId/properties/:id", requireSelf(), getLandlordPropertyOverview);

router.post("/:cognitoId/signature", requireSelf(), imageUpload.single("signature"), uploadSignature);
router.get("/:cognitoId/signature", requireSelf(), getSignature);

router.post("/assign-agent", assignAgent);
router.post("/remove-agent", removeAgent);

router.post(
  "/ownership-verification",
  docUpload.single("document"),
  submitOwnershipVerification
);
router.get("/ownership-verifications/my", getMyOwnershipVerifications);

router.post(
  "/management-agreement",
  docUpload.single("document"),
  uploadManagementAgreement
);

// NOTE: the admin review endpoints (ownership-verifications/all and
// ownership-verifications/:id/review) are mounted in index.ts BEFORE the
// landlord-only auth gate, because they require the "admin" role and this
// router sits behind authMiddleware(["landlord"]). Mounting them here would
// make them permanently unreachable (a token can't be both landlord and admin).

export default router;
