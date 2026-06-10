-- Lease-agreement clause customization (additive, all nullable/defaulted).
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "customLeaseClauses" JSONB;
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "excludedClauseKeys" TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE "Lease" ADD COLUMN IF NOT EXISTS "clausesSnapshot" JSONB;
