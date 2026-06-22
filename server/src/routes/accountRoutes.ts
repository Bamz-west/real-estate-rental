import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  requestAccountDeletion,
  cancelDeletion,
  getDeletionStatusEndpoint,
  exportMyData,
} from "../controllers/accountDeletionControllers";

const router = express.Router();

router.use(authMiddleware(["tenant", "manager", "landlord"]));

// Data portability (NDPR/GDPR) — download all of my data.
router.get("/export", exportMyData);

router.post("/delete", requestAccountDeletion);
router.post("/delete/cancel", cancelDeletion);
router.get("/deletion-status", getDeletionStatusEndpoint);

export default router;
