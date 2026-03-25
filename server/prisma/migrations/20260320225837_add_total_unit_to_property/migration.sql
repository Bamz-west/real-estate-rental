/*
  Warnings:

  - A unique constraint covering the columns `[applicationFeeRef]` on the table `Application` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "applicationFeePaid" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "applicationFeeRef" TEXT,
ADD COLUMN     "unitNumber" TEXT;

-- AlterTable
ALTER TABLE "Lease" ADD COLUMN     "unitNumber" TEXT;

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "totalUnits" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE UNIQUE INDEX "Application_applicationFeeRef_key" ON "Application"("applicationFeeRef");
