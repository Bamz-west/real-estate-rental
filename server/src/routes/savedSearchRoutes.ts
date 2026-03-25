import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { getSavedSearches, createSavedSearch, deleteSavedSearch } from "../controllers/savedSearchControllers";

const router = express.Router();

router.get("/", authMiddleware(["tenant"]), getSavedSearches);
router.post("/", authMiddleware(["tenant"]), createSavedSearch);
router.delete("/:id", authMiddleware(["tenant"]), deleteSavedSearch);

export default router;
