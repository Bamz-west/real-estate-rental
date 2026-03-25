import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  getPropertyReviews,
  createReview,
  updateReview,
  deleteReview,
} from "../controllers/reviewControllers";

const router = express.Router();

// Public: get reviews for a property
router.get("/property/:propertyId", getPropertyReviews);

// Authenticated tenant: create, update, delete reviews
router.post(
  "/property/:propertyId",
  authMiddleware(["tenant"]),
  createReview
);

router.put(
  "/:id",
  authMiddleware(["tenant"]),
  updateReview
);

router.delete(
  "/:id",
  authMiddleware(["tenant"]),
  deleteReview
);

export default router;
