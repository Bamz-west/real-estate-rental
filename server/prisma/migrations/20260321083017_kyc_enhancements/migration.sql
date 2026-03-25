-- CreateEnum
CREATE TYPE "AppealStatus" AS ENUM ('Pending', 'Approved', 'Rejected');

-- AlterTable
ALTER TABLE "Manager" ADD COLUMN     "lastVerificationAt" TIMESTAMP(3),
ADD COLUMN     "verificationAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "verifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "lastVerificationAt" TIMESTAMP(3),
ADD COLUMN     "verificationAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "verifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "VerificationAppeal" (
    "id" SERIAL NOT NULL,
    "cognitoId" TEXT NOT NULL,
    "userType" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "documentUrls" TEXT[],
    "status" "AppealStatus" NOT NULL DEFAULT 'Pending',
    "adminNote" TEXT,
    "reviewedBy" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),

    CONSTRAINT "VerificationAppeal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "VerificationAppeal_cognitoId_idx" ON "VerificationAppeal"("cognitoId");

-- CreateIndex
CREATE INDEX "VerificationAppeal_status_idx" ON "VerificationAppeal"("status");
