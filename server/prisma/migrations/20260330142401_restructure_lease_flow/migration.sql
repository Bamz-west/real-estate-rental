/*
  Warnings:

  - Added the required column `userCognitoId` to the `Notification` table without a default value. This is not possible if the table is not empty.
  - Added the required column `userType` to the `Notification` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
ALTER TYPE "LeaseStatus" ADD VALUE 'TenantSigned';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'LeaseCreated';
ALTER TYPE "NotificationType" ADD VALUE 'LeaseTenantSigned';
ALTER TYPE "NotificationType" ADD VALUE 'LeaseActivated';
ALTER TYPE "NotificationType" ADD VALUE 'MoveInInvoiceGenerated';
ALTER TYPE "NotificationType" ADD VALUE 'MoveInPaymentReceived';
ALTER TYPE "NotificationType" ADD VALUE 'DepositHeld';
ALTER TYPE "NotificationType" ADD VALUE 'RenewalRequested';
ALTER TYPE "NotificationType" ADD VALUE 'RenewalProcessed';
ALTER TYPE "NotificationType" ADD VALUE 'MaintenanceUpdate';
ALTER TYPE "NotificationType" ADD VALUE 'RefundRequested';
ALTER TYPE "NotificationType" ADD VALUE 'RefundProcessed';
ALTER TYPE "NotificationType" ADD VALUE 'BookingConfirmed';
ALTER TYPE "NotificationType" ADD VALUE 'BookingCancelled';

-- DropForeignKey
ALTER TABLE "MoveInInvoice" DROP CONSTRAINT "MoveInInvoice_leaseId_fkey";

-- DropForeignKey
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_tenantCognitoId_fkey";

-- AlterTable
ALTER TABLE "Lease" ADD COLUMN     "managerSignedAt" TIMESTAMP(3),
ADD COLUMN     "managerSignedByName" TEXT,
ADD COLUMN     "managerSignedIp" TEXT;

-- AlterTable
ALTER TABLE "MoveInInvoice" ADD COLUMN     "applicationId" INTEGER,
ALTER COLUMN "leaseId" DROP NOT NULL;

-- AlterTable: Add columns as nullable first, backfill, then set NOT NULL
ALTER TABLE "Notification" ADD COLUMN "userCognitoId" TEXT,
ADD COLUMN "userType" TEXT,
ALTER COLUMN "tenantCognitoId" DROP NOT NULL;

-- Backfill existing rows: copy tenantCognitoId → userCognitoId, set userType = 'tenant'
UPDATE "Notification" SET "userCognitoId" = "tenantCognitoId", "userType" = 'tenant' WHERE "userCognitoId" IS NULL;

-- Now enforce NOT NULL
ALTER TABLE "Notification" ALTER COLUMN "userCognitoId" SET NOT NULL,
ALTER COLUMN "userType" SET NOT NULL;

-- CreateIndex
CREATE INDEX "MoveInInvoice_applicationId_idx" ON "MoveInInvoice"("applicationId");

-- CreateIndex
CREATE INDEX "Notification_userCognitoId_isRead_idx" ON "Notification"("userCognitoId", "isRead");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_tenantCognitoId_fkey" FOREIGN KEY ("tenantCognitoId") REFERENCES "Tenant"("cognitoId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoveInInvoice" ADD CONSTRAINT "MoveInInvoice_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoveInInvoice" ADD CONSTRAINT "MoveInInvoice_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE SET NULL ON UPDATE CASCADE;
