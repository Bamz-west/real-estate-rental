-- Settlement hold window: rent payouts to landlords are held until this time
-- before the auto-payout cron releases them. NULL = release immediately.
ALTER TABLE "Payout" ADD COLUMN IF NOT EXISTS "holdUntil" TIMESTAMP(3);

-- Supports the cron query that scans Pending payouts whose hold has elapsed.
CREATE INDEX IF NOT EXISTS "Payout_status_holdUntil_idx" ON "Payout"("status", "holdUntil");
