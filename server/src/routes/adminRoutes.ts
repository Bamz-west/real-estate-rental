import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import {
  getAdmin,
  getPendingListings,
  getAllListings,
  approveListing,
  rejectListing,
  suspendListing,
  getAllUsers,
  getUserDetail,
  getReports,
  resolveReport,
  dismissReport,
  getAnalyticsOverview,
  verifyUser,
  getPendingVerifications,
  getFlaggedListings,
  batchVerifyUsers,
} from "../controllers/adminControllers";

const router = express.Router();

// All admin routes require admin role
router.use(authMiddleware(["admin"]));

// Admin profile
router.get("/me/:cognitoId", getAdmin);

// Listing moderation
router.get("/listings", getAllListings);
router.get("/listings/pending", getPendingListings);
router.put("/listings/:id/approve", approveListing);
router.put("/listings/:id/reject", rejectListing);
router.put("/listings/:id/suspend", suspendListing);

// User management
router.get("/users", getAllUsers);
router.get("/users/pending-verifications", getPendingVerifications);
router.put("/users/batch-verify", batchVerifyUsers);
router.get("/users/:cognitoId", getUserDetail);
router.put("/users/:cognitoId/verify", verifyUser);

// Reports
router.get("/reports", getReports);
router.put("/reports/:id/resolve", resolveReport);
router.put("/reports/:id/dismiss", dismissReport);

// Analytics
router.get("/analytics/overview", getAnalyticsOverview);

// Fraud Detection
router.get("/listings/flagged", getFlaggedListings);

export default router;
