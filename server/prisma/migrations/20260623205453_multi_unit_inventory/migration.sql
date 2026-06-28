-- CreateEnum
CREATE TYPE "UnitStatus" AS ENUM ('Available', 'Occupied', 'Maintenance', 'Unavailable');

-- AlterTable
ALTER TABLE "Lease" ADD COLUMN     "terminatedAt" TIMESTAMP(3),
ADD COLUMN     "terminationEffectiveDate" TIMESTAMP(3),
ADD COLUMN     "terminationNote" TEXT,
ADD COLUMN     "terminationReason" TEXT,
ADD COLUMN     "terminationRequestedAt" TIMESTAMP(3),
ADD COLUMN     "terminationStatus" TEXT;

-- CreateTable
CREATE TABLE "Unit" (
    "id" SERIAL NOT NULL,
    "propertyId" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "status" "UnitStatus" NOT NULL DEFAULT 'Available',
    "currentLeaseId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Unit_propertyId_idx" ON "Unit"("propertyId");

-- CreateIndex
CREATE INDEX "Unit_status_idx" ON "Unit"("status");

-- CreateIndex
CREATE INDEX "Unit_currentLeaseId_idx" ON "Unit"("currentLeaseId");

-- CreateIndex
CREATE UNIQUE INDEX "Unit_propertyId_label_key" ON "Unit"("propertyId", "label");

-- AddForeignKey
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Unit" ADD CONSTRAINT "Unit_currentLeaseId_fkey" FOREIGN KEY ("currentLeaseId") REFERENCES "Lease"("id") ON DELETE SET NULL ON UPDATE CASCADE;
