-- Agency fee as a percentage of annual rent (0–10). Independent agents set this;
-- landlord (Havyn-managed) listings are pinned to the full 10%.
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "agencyFeePct" DOUBLE PRECISION;

-- Backfill: pin existing landlord (Havyn-managed) listings to the full 10% so the
-- property page renders a percentage for them immediately.
UPDATE "Property" SET "agencyFeePct" = 10 WHERE "managerCognitoId" = 'HAVYN_AGENT' AND "agencyFeePct" IS NULL;
