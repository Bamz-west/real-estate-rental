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
} from "../controllers/managerControllers";
import {
  validateBody,
  createManagerSchema,
  updateManagerSchema,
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

router.get("/:cognitoId", getManager);

router.put("/:cognitoId", validateBody(updateManagerSchema), updateManager);

router.get("/:cognitoId/properties", getManagerProperties);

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

router.post("/", validateBody(createManagerSchema), createManager);

export default router;
