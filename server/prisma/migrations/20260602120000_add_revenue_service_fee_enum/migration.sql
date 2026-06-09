-- Add RevenueServiceFee to LedgerEntryType so service-charge revenue is tracked.
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'RevenueServiceFee';
