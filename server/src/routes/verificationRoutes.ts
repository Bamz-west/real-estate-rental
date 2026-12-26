import express from "express";
import { getVerificationToken } from "../controllers/verificationControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

// Authenticated — user requests a verification token
router.post("/token", authMiddleware(["tenant", "manager"]), getVerificationToken);

// The Smile Identity result callback (POST /verification/callback) is
// registered in index.ts, ahead of CORS: Smile's servers send no Origin header.

export default router;
