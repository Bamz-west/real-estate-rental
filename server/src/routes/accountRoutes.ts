import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  requestAccountDeletion,
  cancelDeletion,
  getDeletionStatusEndpoint,
} from "../controllers/accountDeletionControllers";

const router = express.Router();

router.use(authMiddleware(["tenant", "manager", "landlord"]));

router.post("/delete", requestAccountDeletion);
router.post("/delete/cancel", cancelDeletion);
router.get("/deletion-status", getDeletionStatusEndpoint);

export default router;
