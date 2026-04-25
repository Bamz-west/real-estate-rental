import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import multer from "multer";
import {
  getAdmin,
  getPendingListings,
  getAllListings,
  approveListing,
  rejectListing,
  suspendListing,
  setListingVerified,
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
  uploadLawyerStamp,
  getLawyerStamp,
  getPlatformSettings,
} from "../controllers/adminControllers";

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Only PNG, JPEG, or WebP images are allowed"));
    }
  },
});
import {
  getAllTickets,
  assignTicket,
  updateTicketStatus,
  updateTicketPriority,
  escalateTicket,
  addInternalNote,
  getSupportAnalytics,
  getSlABreaches,
  getCannedResponses,
  createCannedResponse,
  updateCannedResponse,
  deleteCannedResponse,
  createFaqArticle,
  updateFaqArticle,
  deleteFaqArticle,
} from "../controllers/adminSupportControllers";
import {
  getFinancialOverview,
  getAdminEscrowHolds,
  getTransactionLog,
} from "../controllers/adminFinancialControllers";
import {
  adminDeleteUser,
  getAdminDeletions,
} from "../controllers/accountDeletionControllers";
import {
  listAuditLog,
  getEntityAuditHistory,
  verifyAuditIntegrity,
  exportAuditLog,
} from "../controllers/auditControllers";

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
router.put("/listings/:id/verify", setListingVerified);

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

// Support Tickets
router.get("/support/tickets", getAllTickets);
router.get("/support/analytics", getSupportAnalytics);
router.get("/support/sla-breaches", getSlABreaches);
router.put("/support/tickets/:id/assign", assignTicket);
router.put("/support/tickets/:id/status", updateTicketStatus);
router.put("/support/tickets/:id/priority", updateTicketPriority);
router.put("/support/tickets/:id/escalate", escalateTicket);
router.post("/support/tickets/:id/internal-note", addInternalNote);

// Canned Responses
router.get("/support/canned-responses", getCannedResponses);
router.post("/support/canned-responses", createCannedResponse);
router.put("/support/canned-responses/:id", updateCannedResponse);
router.delete("/support/canned-responses/:id", deleteCannedResponse);

// FAQ Management
router.post("/support/faq", createFaqArticle);
router.put("/support/faq/:id", updateFaqArticle);
router.delete("/support/faq/:id", deleteFaqArticle);

// Financial
router.get("/financial/overview", getFinancialOverview);
router.get("/financial/escrow", getAdminEscrowHolds);
router.get("/financial/transactions", getTransactionLog);

// Account Deletion
router.get("/deletions", getAdminDeletions);
router.post("/users/:cognitoId/delete", adminDeleteUser);

// Platform Settings
router.get("/settings", getPlatformSettings);
router.get("/settings/lawyer-stamp", getLawyerStamp);
router.post("/settings/lawyer-stamp", imageUpload.single("stamp"), uploadLawyerStamp);

// Audit Log (admin role gating + meta-logging happens inside controllers)
router.get("/audit-log", listAuditLog);
router.get("/audit-log/entity/:entityType/:entityId", getEntityAuditHistory);
router.post("/audit-log/verify", verifyAuditIntegrity);
router.get("/audit-log/export", exportAuditLog);

export default router;
