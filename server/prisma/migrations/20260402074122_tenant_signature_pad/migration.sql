-- AlterTable
ALTER TABLE "Lease" ADD COLUMN     "managerSignatureUrl" TEXT,
ADD COLUMN     "tenantSignatureUrl" TEXT;

-- AlterTable
ALTER TABLE "Manager" ADD COLUMN     "signatureUrl" TEXT;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "signatureUrl" TEXT;
