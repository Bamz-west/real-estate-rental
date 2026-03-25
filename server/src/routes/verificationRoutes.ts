import express from "express";
import { getVerificationToken, handleSmileCallback } from "../controllers/verificationControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

// Authenticated — user requests a verification token
router.post("/token", authMiddleware(["tenant", "manager"]), getVerificationToken);

// Public webhook — Smile Identity sends results here (secured by signature verification)
router.post("/callback", handleSmileCallback);

export default router;
