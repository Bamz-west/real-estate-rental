-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "promotedUntil" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Property_promotedUntil_idx" ON "Property"("promotedUntil");
