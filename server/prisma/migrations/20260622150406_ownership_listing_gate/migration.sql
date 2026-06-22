-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "OwnershipDocType" ADD VALUE 'AuthorizationToLet';
ALTER TYPE "OwnershipDocType" ADD VALUE 'ManagementAgreement';
ALTER TYPE "OwnershipDocType" ADD VALUE 'PowerOfAttorney';

-- DropForeignKey
ALTER TABLE "OwnershipVerification" DROP CONSTRAINT "OwnershipVerification_landlordCognitoId_fkey";

-- AlterTable
ALTER TABLE "OwnershipVerification" ADD COLUMN     "submittedByCognitoId" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "submitterRole" TEXT NOT NULL DEFAULT 'landlord',
ALTER COLUMN "landlordCognitoId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "ownershipVerifiedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "OwnershipVerification_submittedByCognitoId_idx" ON "OwnershipVerification"("submittedByCognitoId");

-- AddForeignKey
ALTER TABLE "OwnershipVerification" ADD CONSTRAINT "OwnershipVerification_landlordCognitoId_fkey" FOREIGN KEY ("landlordCognitoId") REFERENCES "Landlord"("cognitoId") ON DELETE SET NULL ON UPDATE CASCADE;
