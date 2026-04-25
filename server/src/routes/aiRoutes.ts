import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { generateDescription, suggestPrice, parseSearchQuery } from "../controllers/aiControllers";

const router = express.Router();

router.post("/generate-description", authMiddleware(["manager", "landlord"]), generateDescription);
router.post("/suggest-price", authMiddleware(["manager", "landlord"]), suggestPrice);
// Previously public — drained Anthropic credits. Gate behind auth so at least
// a compromised tenant account is attributable and rate-limited per user.
router.post("/parse-search", authMiddleware(["tenant", "manager", "landlord", "admin"]), parseSearchQuery);

export default router;
