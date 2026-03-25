import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { createReport } from "../controllers/adminControllers";

const router = express.Router();

// Any authenticated user can submit a report
router.post("/", authMiddleware(["tenant", "manager"]), createReport);

export default router;
