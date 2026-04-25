-- AlterEnum
ALTER TYPE "PayoutStatus" ADD VALUE 'Reversed';

-- AlterTable
ALTER TABLE "Payout" ADD COLUMN     "failureReason" TEXT,
ADD COLUMN     "lastAttemptAt" TIMESTAMP(3),
ADD COLUMN     "moveInInvoiceId" INTEGER,
ADD COLUMN     "retryCount" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Payout_moveInInvoiceId_idx" ON "Payout"("moveInInvoiceId");

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_moveInInvoiceId_fkey" FOREIGN KEY ("moveInInvoiceId") REFERENCES "MoveInInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
