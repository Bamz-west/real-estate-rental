import express from "express";
import { authMiddleware } from "../middleware/authMiddleware";
import { adminOriginMiddleware } from "../middleware/adminOriginMiddleware";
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
  updatePlatformSetting,
} from "../controllers/adminControllers";
import {
  listAdmins,
  deactivateAdmin,
  reactivateAdmin,
  changeAdminRole,
  listInvitations,
  createInvitation,
  revokeInvitation,
  activateInvitation,
} from "../controllers/adminInvitationControllers";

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
import { getPnL, exportPnLCsv } from "../controllers/adminPnLControllers";
import {
  exportPayoutsCsv,
  exportRefundsCsv,
  exportEscrowCsv,
  exportDepositClaimsCsv,
  exportPaymentsCsv,
} from "../controllers/complianceExportControllers";
import {
  listSuppressionsAdmin,
  removeSuppressionAdmin,
} from "../controllers/sesWebhookControllers";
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
import {
  listFourEyesApprovals,
  approveApproval,
  rejectApproval,
} from "../controllers/fourEyesControllers";
import { requireFreshMfa } from "../middleware/mfaMiddleware";
import { requireActiveAdminSession } from "../middleware/adminSessionMiddleware";
import {
  startSessionController,
  endSessionController,
} from "../controllers/adminSessionControllers";
import {
  getPayoutConfig,
  updatePayoutConfig,
  syncPaystackSplit,
} from "../controllers/propertyPayoutConfigControllers";
import {
  listClaimsAdmin,
  adjudicateClaim,
} from "../controllers/depositClaimControllers";
import {
  requireFinanceAdmin,
  requireSuperAdmin,
  requireAdmin,
  requireSupportAdmin,
  requireOpsAdmin,
} from "../middleware/adminRoleMiddleware";
import {
  getOpsAgentsOverview,
  getOpsAgentDetail,
} from "../controllers/opsControllers";

const router = express.Router();

// Phase 3: enforce that admin requests come from the admin subdomain. No-op
// when ADMIN_ALLOWED_ORIGINS is unset (legacy mode while subdomain is being
// rolled out). Runs BEFORE auth so unauth'd probes from the wrong origin are
// rejected without burning auth cycles.
router.use(adminOriginMiddleware);

// All admin routes require admin role
router.use(authMiddleware(["admin"]));

// §11/§13 phase 2 — enforce 15-min idle / 8h absolute / 1 concurrent session
// for admin endpoints. Exempts /me/:id (used pre-session during login),
// /session/start, /session/end. No-op under DEV_AUTH_BYPASS.
router.use(requireActiveAdminSession);

// Session lifecycle (called by the admin login page after Cognito + TOTP).
router.post("/session/start", startSessionController);
router.post("/session/end", endSessionController);

// Admin profile
router.get("/me/:cognitoId", getAdmin);

// Listing moderation — content-moderation tier (SuperAdmin / Admin /
// ContentModerator). Mirrors the client RequireAdminTier on /admin/listings.
// NOTE: /listings/flagged is registered below (fraud) but shares this tier.
router.get("/listings", requireOpsAdmin(), getAllListings);
router.get("/listings/pending", requireOpsAdmin(), getPendingListings);
router.put("/listings/:id/approve", requireOpsAdmin(), approveListing);
router.put("/listings/:id/reject", requireOpsAdmin(), rejectListing);
router.put("/listings/:id/suspend", requireOpsAdmin(), suspendListing);
router.put("/listings/:id/verify", requireOpsAdmin(), setListingVerified);

// User management — content-moderation tier for read/verify (matches the
// client /admin/users guard).
router.get("/users", requireOpsAdmin(), getAllUsers);
router.get("/users/pending-verifications", requireOpsAdmin(), getPendingVerifications);
router.put("/users/batch-verify", requireOpsAdmin(), batchVerifyUsers);
router.get("/users/:cognitoId", requireOpsAdmin(), getUserDetail);
router.put("/users/:cognitoId/verify", requireOpsAdmin(), verifyUser);

// Reports — support tier.
router.get("/reports", requireSupportAdmin(), getReports);
router.put("/reports/:id/resolve", requireSupportAdmin(), resolveReport);
router.put("/reports/:id/dismiss", requireSupportAdmin(), dismissReport);

// Analytics overview — feeds the shared admin dashboard, visible to every
// active admin tier. authMiddleware + active session already gate it; the
// controller returns only aggregate figures (no PII / money movement).
router.get("/analytics/overview", getAnalyticsOverview);

// Fraud Detection — content-moderation tier (same as listing moderation).
router.get("/listings/flagged", requireOpsAdmin(), getFlaggedListings);

// Support Tickets — support tier.
router.get("/support/tickets", requireSupportAdmin(), getAllTickets);
router.get("/support/analytics", requireSupportAdmin(), getSupportAnalytics);
router.get("/support/sla-breaches", requireSupportAdmin(), getSlABreaches);
router.put("/support/tickets/:id/assign", requireSupportAdmin(), assignTicket);
router.put("/support/tickets/:id/status", requireSupportAdmin(), updateTicketStatus);
router.put("/support/tickets/:id/priority", requireSupportAdmin(), updateTicketPriority);
router.put("/support/tickets/:id/escalate", requireSupportAdmin(), escalateTicket);
router.post("/support/tickets/:id/internal-note", requireSupportAdmin(), addInternalNote);

// Canned Responses — support tier.
router.get("/support/canned-responses", requireSupportAdmin(), getCannedResponses);
router.post("/support/canned-responses", requireSupportAdmin(), createCannedResponse);
router.put("/support/canned-responses/:id", requireSupportAdmin(), updateCannedResponse);
router.delete("/support/canned-responses/:id", requireSupportAdmin(), deleteCannedResponse);

// FAQ Management — support tier.
router.post("/support/faq", requireSupportAdmin(), createFaqArticle);
router.put("/support/faq/:id", requireSupportAdmin(), updateFaqArticle);
router.delete("/support/faq/:id", requireSupportAdmin(), deleteFaqArticle);

// Financial reads — finance tier (matches client /admin/finance guard).
router.get("/financial/overview", requireFinanceAdmin(), getFinancialOverview);
router.get("/financial/escrow", requireFinanceAdmin(), getAdminEscrowHolds);
router.get("/financial/transactions", requireFinanceAdmin(), getTransactionLog);

// P&L dashboard — sourced from RevenueLedger (signed kobo) so figures are
// stable. FinanceAdmin tier; export streams a CSV of every ledger row in the
// window for accounting reconciliation.
router.get("/financial/pnl", requireFinanceAdmin(), getPnL);
router.get("/financial/pnl/export", requireFinanceAdmin(), exportPnLCsv);

// Compliance: full-window downloadable financial trails. Each streams the
// entire filtered table as signed CSV (X-Export-Signature) and is itself
// audited. FinanceAdmin tier. Accepts ?startDate=&endDate=.
router.get("/financial/payments/export", requireFinanceAdmin(), exportPaymentsCsv);
router.get("/financial/payouts/export", requireFinanceAdmin(), exportPayoutsCsv);
router.get("/financial/refunds/export", requireFinanceAdmin(), exportRefundsCsv);
router.get("/financial/escrow/export", requireFinanceAdmin(), exportEscrowCsv);
router.get("/financial/deposit-claims/export", requireFinanceAdmin(), exportDepositClaimsCsv);

// Email suppression list — populated by SES bounce/complaint webhook. Admins
// can review and manually unsuppress (e.g. user confirms the bounce was a
// one-off transient issue).
// Deliverability tooling — platform-admin tier. Unsuppressing an address
// re-enables sending to it, so keep it off the general admin surface.
router.get("/email-suppressions", requireAdmin(), listSuppressionsAdmin);
router.delete("/email-suppressions/:email", requireAdmin(), removeSuppressionAdmin);

// Account Deletion — destructive. Platform-admin tier; the controller also
// refuses to delete admin accounts and self.
router.get("/deletions", requireAdmin(), getAdminDeletions);
router.post("/users/:cognitoId/delete", requireAdmin(), adminDeleteUser);

// Ops team oversight — per-agent book, revenue attribution, audit trail.
// Governance data (staff performance + platform revenue), so Super/Admin only.
router.get("/ops-agents", requireAdmin(), getOpsAgentsOverview);
router.get("/ops-agents/:id", requireAdmin(), getOpsAgentDetail);

// Platform Settings — SuperAdmin only (mirrors the client /admin/settings
// guard). Reads are SuperAdmin too since the page itself is SuperAdmin-gated.
router.get("/settings", requireSuperAdmin(), getPlatformSettings);
router.get("/settings/lawyer-stamp", requireSuperAdmin(), getLawyerStamp);
// Generic key/value setting upsert. SuperAdmin + fresh MFA. The controller
// itself enforces an allowlist of keys so a misrouted payload can't quietly
// create new settings rows.
router.put(
  "/settings",
  requireSuperAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  updatePlatformSetting
);
// Lawyer stamp affects every lease generated after the swap (existing leases
// keep their snapshot). Locked to SuperAdmin + fresh MFA so a compromised
// support session can't quietly swap legal artifacts.
router.post(
  "/settings/lawyer-stamp",
  requireSuperAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  imageUpload.single("stamp"),
  uploadLawyerStamp
);

// Audit Log — finance/governance tier (matches client /admin/audit guard).
// The controllers ALSO enforce per-tier scoping internally (FinanceAdmin sees
// only financial entities); this route guard is defense-in-depth so a lower
// tier can't reach the endpoint at all.
router.get("/audit-log", requireFinanceAdmin(), listAuditLog);
router.get("/audit-log/entity/:entityType/:entityId", requireFinanceAdmin(), getEntityAuditHistory);
router.post("/audit-log/verify", requireSuperAdmin(), verifyAuditIntegrity);
router.get("/audit-log/export", requireFinanceAdmin(), exportAuditLog);

// Four-Eyes Approvals — sensitive operations queued for second-admin sign-off.
// Approving/rejecting both require fresh MFA (5 min) — these unlock real money
// or grant access, so we want a recent TOTP touch even if the session is alive.
router.get("/four-eyes", requireFinanceAdmin(), listFourEyesApprovals);
router.post("/four-eyes/:id/approve", requireFinanceAdmin(), requireFreshMfa({ withinMinutes: 5 }), approveApproval);
router.post("/four-eyes/:id/reject", requireFinanceAdmin(), requireFreshMfa({ withinMinutes: 5 }), rejectApproval);

// Per-property payout configuration — Variant 2 splits + late penalty splits +
// agent-fee recipient. Finance/SuperAdmin only. Sync endpoint creates/updates
// the Paystack Multi-Split group when manager rent share > 0.
router.get("/properties/:propertyId/payout-config", requireFinanceAdmin(), getPayoutConfig);
router.put(
  "/properties/:propertyId/payout-config",
  requireFinanceAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  updatePayoutConfig
);
router.post(
  "/properties/:propertyId/payout-config/sync-paystack-split",
  requireFinanceAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  syncPaystackSplit
);

// Caution-deposit claim adjudication. Listing is open to all admins; deciding
// the split (≥₦1M auto-routed through 4-eyes via the controller) requires
// FinanceAdmin tier + fresh MFA.
router.get("/deposit-claims", requireFinanceAdmin(), listClaimsAdmin);
router.post(
  "/deposit-claims/:id/adjudicate",
  requireFinanceAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  adjudicateClaim
);

// Admin governance — list/deactivate/reactivate/role-change peers, manage
// pending invitations. All SuperAdmin-only; mutations require fresh MFA.
// Activation of a newly-accepted invite enforces 4-eyes inside the controller
// (the second SuperAdmin must be different from the inviter).
router.get("/admins", requireSuperAdmin(), listAdmins);
router.put(
  "/admins/:cognitoId/deactivate",
  requireSuperAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  deactivateAdmin
);
router.put(
  "/admins/:cognitoId/reactivate",
  requireSuperAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  reactivateAdmin
);
router.put(
  "/admins/:cognitoId/role",
  requireSuperAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  changeAdminRole
);

router.get("/invitations", requireSuperAdmin(), listInvitations);
router.post(
  "/invitations",
  requireSuperAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  createInvitation
);
router.delete(
  "/invitations/:id",
  requireSuperAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  revokeInvitation
);
router.post(
  "/invitations/:id/activate",
  requireSuperAdmin(),
  requireFreshMfa({ withinMinutes: 5 }),
  activateInvitation
);

export default router;
