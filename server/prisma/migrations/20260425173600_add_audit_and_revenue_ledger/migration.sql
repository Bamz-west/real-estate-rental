-- ============================================================================
-- AUDIT LOG (tamper-evident, append-only)
-- RevenueLedger (P&L source of truth)
-- ============================================================================

-- CreateEnum: ActorType
CREATE TYPE "ActorType" AS ENUM ('User', 'System', 'Webhook', 'Cron');

-- CreateEnum: LedgerEntryType
CREATE TYPE "LedgerEntryType" AS ENUM (
  'RevenueRentCommission',
  'RevenueApplicationFee',
  'RevenueLegalFee',
  'RevenueLatePenalty',
  'RevenueListingPromotion',
  'RevenueSubscription',
  'CostPaystackProcessing',
  'CostPaystackTransfer',
  'CostSmsEmail',
  'CostSmileKyc',
  'CostAnthropicAi',
  'AdjustmentRefund',
  'AdjustmentDispute'
);

-- CreateTable: AuditLog
CREATE TABLE "AuditLog" (
  "id"             BIGSERIAL PRIMARY KEY,
  "eventTime"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actorType"      "ActorType"  NOT NULL,
  "actorId"        TEXT,
  "actorIp"        TEXT,
  "actorUserAgent" TEXT,
  "action"         TEXT         NOT NULL,
  "entityType"     TEXT         NOT NULL,
  "entityId"       TEXT         NOT NULL,
  "before"         JSONB,
  "after"          JSONB,
  "metadata"       JSONB,
  "hash"           TEXT         NOT NULL,
  "prevHash"       TEXT
);

CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog" ("entityType", "entityId");
CREATE INDEX "AuditLog_actorId_idx"             ON "AuditLog" ("actorId");
CREATE INDEX "AuditLog_eventTime_idx"           ON "AuditLog" ("eventTime");
CREATE INDEX "AuditLog_action_idx"              ON "AuditLog" ("action");

-- CreateTable: RevenueLedger
CREATE TABLE "RevenueLedger" (
  "id"                BIGSERIAL PRIMARY KEY,
  "eventTime"         TIMESTAMP(3)      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "type"              "LedgerEntryType" NOT NULL,
  "amountKobo"        BIGINT            NOT NULL,
  "currency"          TEXT              NOT NULL DEFAULT 'NGN',
  "paymentId"         INTEGER,
  "payoutId"          INTEGER,
  "refundId"          INTEGER,
  "bookingId"         INTEGER,
  "leaseId"           INTEGER,
  "propertyId"        INTEGER,
  "counterpartyType"  TEXT,
  "counterpartyId"    TEXT,
  "paystackReference" TEXT,
  "settled"           BOOLEAN           NOT NULL DEFAULT false,
  "settledAt"         TIMESTAMP(3),
  "metadata"          JSONB
);

CREATE INDEX "RevenueLedger_eventTime_idx"      ON "RevenueLedger" ("eventTime");
CREATE INDEX "RevenueLedger_type_idx"           ON "RevenueLedger" ("type");
CREATE INDEX "RevenueLedger_propertyId_idx"     ON "RevenueLedger" ("propertyId");
CREATE INDEX "RevenueLedger_counterpartyId_idx" ON "RevenueLedger" ("counterpartyId");
CREATE INDEX "RevenueLedger_settled_idx"        ON "RevenueLedger" ("settled");
CREATE INDEX "RevenueLedger_paymentId_idx"      ON "RevenueLedger" ("paymentId");
