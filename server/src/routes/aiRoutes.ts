import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { generateDescription, suggestPrice, parseSearchQuery } from "../controllers/aiControllers";

const router = express.Router();

router.post("/generate-description", authMiddleware(["manager"]), generateDescription);
router.post("/suggest-price", authMiddleware(["manager"]), suggestPrice);
router.post("/parse-search", parseSearchQuery);

export default router;
