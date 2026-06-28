-- AlterTable
ALTER TABLE "Landlord" ADD COLUMN     "assignedOpsAgentId" INTEGER;

-- CreateIndex
CREATE INDEX "Landlord_assignedOpsAgentId_idx" ON "Landlord"("assignedOpsAgentId");

-- AddForeignKey
ALTER TABLE "Landlord" ADD CONSTRAINT "Landlord_assignedOpsAgentId_fkey" FOREIGN KEY ("assignedOpsAgentId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
