import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { requireFreshMfa } from "../middleware/mfaMiddleware";
import {
  enrollMfa,
  verifyMfa,
  getMfaStatus,
  disableMfa,
  regenerateBackupCodesController,
} from "../controllers/mfaControllers";

const router = express.Router();

// Available to all authenticated users (any role)
router.use(authMiddleware(["tenant", "manager", "landlord", "admin"]));

// Status — what's the user's MFA enrollment state?
router.get("/status", getMfaStatus);

// Enroll — returns secret + QR + backup codes ONCE
router.post("/enroll", enrollMfa);

// Verify a TOTP code (or backup code) — used for both initial confirmation
// and step-up MFA freshness during a session.
router.post("/verify", verifyMfa);

// Disabling MFA and regenerating backup codes are themselves sensitive —
// require a fresh TOTP verification within the last 5 minutes.
router.post("/disable", requireFreshMfa({ withinMinutes: 5 }), disableMfa);
router.post("/backup-codes/regenerate", requireFreshMfa({ withinMinutes: 5 }), regenerateBackupCodesController);

export default router;
