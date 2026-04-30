-- Phase 4: money-flow correctness
--
-- Adds:
--   * PayoutStatus.BlockedNoAccount      — for payouts with missing PayoutAccount
--   * EscrowStatus.PendingRelease, Adjudicated, Disputed
--   * DepositClaimStatus enum
--   * EscrowHold lifecycle date columns
--   * PropertyPayoutConfig table         — per-property split configuration
--   * DepositClaim table                 — landlord/manager claims on caution deposits

-- ─── Enum extensions ─────────────────────────────────────────
ALTER TYPE "PayoutStatus" ADD VALUE IF NOT EXISTS 'BlockedNoAccount';

ALTER TYPE "EscrowStatus" ADD VALUE IF NOT EXISTS 'PendingRelease';
ALTER TYPE "EscrowStatus" ADD VALUE IF NOT EXISTS 'Adjudicated';
ALTER TYPE "EscrowStatus" ADD VALUE IF NOT EXISTS 'Disputed';

-- ─── New enum: DepositClaimStatus ────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DepositClaimStatus') THEN
    CREATE TYPE "DepositClaimStatus" AS ENUM (
      'Pending',
      'Adjudicated',
      'TenantDisputed',
      'Final',
      'Withdrawn'
    );
  END IF;
END$$;

-- ─── EscrowHold lifecycle columns ────────────────────────────
ALTER TABLE "EscrowHold"
  ADD COLUMN IF NOT EXISTS "claimWindowEndsAt"          TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "counterDisputeWindowEndsAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "EscrowHold_claimWindowEndsAt_idx"
  ON "EscrowHold" ("claimWindowEndsAt");
CREATE INDEX IF NOT EXISTS "EscrowHold_counterDisputeWindowEndsAt_idx"
  ON "EscrowHold" ("counterDisputeWindowEndsAt");

-- ─── PropertyPayoutConfig ────────────────────────────────────
CREATE TABLE IF NOT EXISTS "PropertyPayoutConfig" (
  "id"                         SERIAL PRIMARY KEY,
  "propertyId"                 INTEGER NOT NULL,
  "havynRentSharePct"          DOUBLE PRECISION NOT NULL DEFAULT 5.0,
  "landlordRentSharePct"       DOUBLE PRECISION NOT NULL DEFAULT 95.0,
  "managerRentSharePct"        DOUBLE PRECISION NOT NULL DEFAULT 0.0,
  "paystackSplitCode"          TEXT,
  "agentFeeRecipientCognitoId" TEXT,
  "agentFeeRecipientType"      TEXT,
  "latePenaltyHavynPct"        DOUBLE PRECISION NOT NULL DEFAULT 40.0,
  "latePenaltyLandlordPct"     DOUBLE PRECISION NOT NULL DEFAULT 60.0,
  "createdAt"                  TIMESTAMP(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"                  TIMESTAMP(3)     NOT NULL,
  "updatedByAdminId"           INTEGER,
  CONSTRAINT "PropertyPayoutConfig_propertyId_key" UNIQUE ("propertyId"),
  CONSTRAINT "PropertyPayoutConfig_paystackSplitCode_key" UNIQUE ("paystackSplitCode"),
  CONSTRAINT "PropertyPayoutConfig_propertyId_fkey"
    FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "PropertyPayoutConfig_propertyId_idx"
  ON "PropertyPayoutConfig" ("propertyId");

-- ─── DepositClaim ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "DepositClaim" (
  "id"                  SERIAL PRIMARY KEY,
  "escrowHoldId"        INTEGER NOT NULL,
  "claimantCognitoId"   TEXT NOT NULL,
  "claimantRole"        TEXT NOT NULL,
  "claimAmount"         DOUBLE PRECISION NOT NULL,
  "reason"              TEXT NOT NULL,
  "evidenceUrls"        TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "status"              "DepositClaimStatus" NOT NULL DEFAULT 'Pending',
  "adjudicatorAdminId"  INTEGER,
  "adjudicationReason"  TEXT,
  "adjudicatedSplit"    JSONB,
  "adjudicatedAt"       TIMESTAMP(3),
  "tenantDisputeReason" TEXT,
  "tenantDisputedAt"    TIMESTAMP(3),
  "createdAt"           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DepositClaim_escrowHoldId_fkey"
    FOREIGN KEY ("escrowHoldId") REFERENCES "EscrowHold"("id") ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS "DepositClaim_escrowHoldId_idx"
  ON "DepositClaim" ("escrowHoldId");
CREATE INDEX IF NOT EXISTS "DepositClaim_claimantCognitoId_idx"
  ON "DepositClaim" ("claimantCognitoId");
CREATE INDEX IF NOT EXISTS "DepositClaim_status_idx"
  ON "DepositClaim" ("status");
