import express from "express";
import { autocomplete, placeDetails } from "../controllers/placesControllers";
import { authMiddleware } from "../middleware/authMiddleware";

const router = express.Router();

router.get("/autocomplete", authMiddleware(["manager", "tenant"]), autocomplete);
router.get("/details", authMiddleware(["manager", "tenant"]), placeDetails);

export default router;
