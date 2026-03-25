-- CreateEnum
CREATE TYPE "OwnershipDocType" AS ENUM ('CofO', 'DeedOfAssignment', 'SurveyPlan', 'Receipt');

-- CreateEnum
CREATE TYPE "OwnershipStatus" AS ENUM ('Pending', 'Verified', 'Rejected');

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "agentCommission" DOUBLE PRECISION,
ADD COLUMN     "landlordCognitoId" TEXT,
ADD COLUMN     "managementAgreementUrl" TEXT;

-- CreateTable
CREATE TABLE "Landlord" (
    "id" SERIAL NOT NULL,
    "cognitoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phoneNumber" TEXT NOT NULL,
    "profileImageUrl" TEXT,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "verificationStatus" TEXT,
    "nin" TEXT,
    "ninVerified" BOOLEAN NOT NULL DEFAULT false,
    "cacNumber" TEXT,
    "cacVerified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Landlord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipVerification" (
    "id" SERIAL NOT NULL,
    "propertyId" INTEGER NOT NULL,
    "landlordCognitoId" TEXT NOT NULL,
    "documentType" "OwnershipDocType" NOT NULL,
    "documentUrl" TEXT NOT NULL,
    "status" "OwnershipStatus" NOT NULL DEFAULT 'Pending',
    "reviewedBy" TEXT,
    "reviewNotes" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnershipVerification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Landlord_cognitoId_key" ON "Landlord"("cognitoId");

-- CreateIndex
CREATE INDEX "OwnershipVerification_propertyId_idx" ON "OwnershipVerification"("propertyId");

-- CreateIndex
CREATE INDEX "OwnershipVerification_landlordCognitoId_idx" ON "OwnershipVerification"("landlordCognitoId");

-- CreateIndex
CREATE INDEX "OwnershipVerification_status_idx" ON "OwnershipVerification"("status");

-- CreateIndex
CREATE INDEX "Property_landlordCognitoId_idx" ON "Property"("landlordCognitoId");

-- AddForeignKey
ALTER TABLE "Property" ADD CONSTRAINT "Property_landlordCognitoId_fkey" FOREIGN KEY ("landlordCognitoId") REFERENCES "Landlord"("cognitoId") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipVerification" ADD CONSTRAINT "OwnershipVerification_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipVerification" ADD CONSTRAINT "OwnershipVerification_landlordCognitoId_fkey" FOREIGN KEY ("landlordCognitoId") REFERENCES "Landlord"("cognitoId") ON DELETE RESTRICT ON UPDATE CASCADE;
