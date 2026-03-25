-- CreateEnum
CREATE TYPE "RefundReason" AS ENUM ('Cancellation', 'DepositReturn', 'Overpayment', 'Dispute');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('Pending', 'Approved', 'Processing', 'Completed', 'Rejected');

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "securityDepositMonths" INTEGER DEFAULT 1;

-- CreateTable
CREATE TABLE "Refund" (
    "id" SERIAL NOT NULL,
    "leaseId" INTEGER,
    "bookingId" INTEGER,
    "paymentId" INTEGER,
    "tenantCognitoId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "reason" "RefundReason" NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'Pending',
    "paystackRefundRef" TEXT,
    "approvedBy" TEXT,
    "notes" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Refund_paystackRefundRef_key" ON "Refund"("paystackRefundRef");

-- CreateIndex
CREATE INDEX "Refund_tenantCognitoId_idx" ON "Refund"("tenantCognitoId");

-- CreateIndex
CREATE INDEX "Refund_status_idx" ON "Refund"("status");

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
