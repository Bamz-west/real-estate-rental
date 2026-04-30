import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { fileClaim, disputeClaim } from "../controllers/depositClaimControllers";

const router = express.Router();

// Manager/landlord file a claim against a caution deposit during the 7-day
// post-lease window.
router.post("/file", authMiddleware(["manager", "landlord"]), fileClaim);

// Tenant counter-disputes an admin-adjudicated split during their 7-day
// counter-dispute window.
router.post("/:id/dispute", authMiddleware(["tenant"]), disputeClaim);

export default router;
