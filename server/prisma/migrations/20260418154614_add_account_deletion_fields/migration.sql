-- AlterTable
ALTER TABLE "Landlord" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletionReason" TEXT,
ADD COLUMN     "deletionScheduledAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Manager" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletionReason" TEXT,
ADD COLUMN     "deletionScheduledAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletionReason" TEXT,
ADD COLUMN     "deletionScheduledAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AccountDeletion" (
    "id" SERIAL NOT NULL,
    "cognitoId" TEXT NOT NULL,
    "userType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Scheduled',
    "requestedBy" TEXT NOT NULL,
    "reason" TEXT,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "anonymizedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountDeletion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccountDeletion_cognitoId_idx" ON "AccountDeletion"("cognitoId");

-- CreateIndex
CREATE INDEX "AccountDeletion_status_idx" ON "AccountDeletion"("status");

-- CreateIndex
CREATE INDEX "AccountDeletion_scheduledFor_idx" ON "AccountDeletion"("scheduledFor");
