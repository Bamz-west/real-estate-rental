-- ============================================================================
-- ADMIN GOVERNANCE + MFA / 2FA
--   * AdminRole enum: add Admin, SupportAdmin (keep ContentModerator/SupportAgent
--     as deprecated for back-compat with any existing records)
--   * UserMfa, MfaVerification — TOTP enrollment + step-up tracking
--   * AdminInvitation — invite flow with 4-eyes activation
--   * FourEyesApproval — pending sensitive operations
--   * Add mfaEnrollmentDeadline to Manager and Landlord (14-day TOTP window)
-- ============================================================================

-- AlterEnum: AdminRole — add new values
ALTER TYPE "AdminRole" ADD VALUE 'Admin';
ALTER TYPE "AdminRole" ADD VALUE 'SupportAdmin';

-- CreateEnum: AdminInvitationStatus
CREATE TYPE "AdminInvitationStatus" AS ENUM (
  'Pending',
  'PendingActivation',
  'Active',
  'Expired',
  'Revoked'
);

-- CreateEnum: FourEyesStatus
CREATE TYPE "FourEyesStatus" AS ENUM (
  'Pending',
  'Approved',
  'Rejected',
  'Executed',
  'Expired'
);

-- AlterTable: Manager — add mfaEnrollmentDeadline
ALTER TABLE "Manager" ADD COLUMN "mfaEnrollmentDeadline" TIMESTAMP(3);

-- AlterTable: Landlord — add mfaEnrollmentDeadline
ALTER TABLE "Landlord" ADD COLUMN "mfaEnrollmentDeadline" TIMESTAMP(3);

-- CreateTable: UserMfa
CREATE TABLE "UserMfa" (
  "id"                   SERIAL PRIMARY KEY,
  "userCognitoId"        TEXT       NOT NULL UNIQUE,
  "userType"             TEXT       NOT NULL,
  "totpSecretEncrypted"  TEXT       NOT NULL,
  "totpSecretIv"         TEXT       NOT NULL,
  "backupCodesHashed"    TEXT[]     NOT NULL DEFAULT ARRAY[]::TEXT[],
  "enrolledAt"           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastVerifiedAt"       TIMESTAMP(3),
  "enabled"              BOOLEAN    NOT NULL DEFAULT true
);
CREATE INDEX "UserMfa_userType_idx" ON "UserMfa" ("userType");

-- CreateTable: MfaVerification
CREATE TABLE "MfaVerification" (
  "id"              BIGSERIAL PRIMARY KEY,
  "userCognitoId"   TEXT       NOT NULL,
  "verifiedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "verificationFor" TEXT,
  "ipAddress"       TEXT
);
CREATE INDEX "MfaVerification_userCognitoId_verifiedAt_idx"
  ON "MfaVerification" ("userCognitoId", "verifiedAt");

-- CreateTable: AdminInvitation
CREATE TABLE "AdminInvitation" (
  "id"                SERIAL PRIMARY KEY,
  "email"             TEXT                    NOT NULL,
  "role"              "AdminRole"             NOT NULL,
  "invitedBy"         TEXT                    NOT NULL,
  "inviteTokenHash"   TEXT                    NOT NULL UNIQUE,
  "ipAllowlist"       TEXT[]                  NOT NULL DEFAULT ARRAY[]::TEXT[],
  "expiresAt"         TIMESTAMP(3)            NOT NULL,
  "acceptedAt"        TIMESTAMP(3),
  "cognitoId"         TEXT,
  "status"            "AdminInvitationStatus" NOT NULL DEFAULT 'Pending',
  "activatedBy"       TEXT,
  "activatedAt"       TIMESTAMP(3),
  "secondApprovalBy"  TEXT,
  "secondApprovalAt"  TIMESTAMP(3),
  "revokedBy"         TEXT,
  "revokedAt"         TIMESTAMP(3),
  "revokedReason"     TEXT,
  "createdAt"         TIMESTAMP(3)            NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AdminInvitation_email_idx"     ON "AdminInvitation" ("email");
CREATE INDEX "AdminInvitation_status_idx"    ON "AdminInvitation" ("status");
CREATE INDEX "AdminInvitation_expiresAt_idx" ON "AdminInvitation" ("expiresAt");

-- CreateTable: FourEyesApproval
CREATE TABLE "FourEyesApproval" (
  "id"              SERIAL PRIMARY KEY,
  "action"          TEXT                NOT NULL,
  "payload"         JSONB               NOT NULL,
  "amountKobo"      BIGINT,
  "proposedBy"      TEXT                NOT NULL,
  "proposedAt"      TIMESTAMP(3)        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "proposalReason"  TEXT,
  "approvedBy"      TEXT,
  "approvedAt"      TIMESTAMP(3),
  "rejectedBy"      TEXT,
  "rejectedAt"      TIMESTAMP(3),
  "rejectReason"    TEXT,
  "executedAt"      TIMESTAMP(3),
  "executionResult" JSONB,
  "status"          "FourEyesStatus"    NOT NULL DEFAULT 'Pending',
  "expiresAt"       TIMESTAMP(3)        NOT NULL
);
CREATE INDEX "FourEyesApproval_status_idx"     ON "FourEyesApproval" ("status");
CREATE INDEX "FourEyesApproval_proposedBy_idx" ON "FourEyesApproval" ("proposedBy");
CREATE INDEX "FourEyesApproval_action_idx"     ON "FourEyesApproval" ("action");
CREATE INDEX "FourEyesApproval_expiresAt_idx"  ON "FourEyesApproval" ("expiresAt");
