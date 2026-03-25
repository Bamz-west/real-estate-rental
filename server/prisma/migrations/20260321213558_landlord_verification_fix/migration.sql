/*
  Warnings:

  - You are about to drop the column `cacNumber` on the `Landlord` table. All the data in the column will be lost.
  - You are about to drop the column `cacVerified` on the `Landlord` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Landlord" DROP COLUMN "cacNumber",
DROP COLUMN "cacVerified",
ADD COLUMN     "lastVerificationAt" TIMESTAMP(3),
ADD COLUMN     "smileConfidence" DOUBLE PRECISION,
ADD COLUMN     "smileJobId" TEXT,
ADD COLUMN     "smileResultCode" TEXT,
ADD COLUMN     "smileResultText" TEXT,
ADD COLUMN     "smileUserId" TEXT,
ADD COLUMN     "verificationAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "verificationDocUrl" TEXT,
ADD COLUMN     "verificationNote" TEXT,
ADD COLUMN     "verifiedAt" TIMESTAMP(3);
