-- Booking/shortlet money flow: dedicated revenue type + paid timestamp.
ALTER TYPE "LedgerEntryType" ADD VALUE IF NOT EXISTS 'RevenueBookingCommission';
ALTER TABLE "Booking" ADD COLUMN IF NOT EXISTS "paidAt" TIMESTAMP(3);
