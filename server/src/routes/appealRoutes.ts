import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { submitAppeal, getMyAppeal } from "../controllers/appealControllers";
import { getPendingAppeals, reviewAppeal } from "../controllers/adminControllers";

const router = express.Router();

// User-facing
router.post("/", authMiddleware(["tenant", "manager"]), submitAppeal);
router.get("/my-appeal", authMiddleware(["tenant", "manager"]), getMyAppeal);

// Admin
router.get("/pending", authMiddleware(["admin"]), getPendingAppeals);
router.put("/:id/review", authMiddleware(["admin"]), reviewAppeal);

export default router;
