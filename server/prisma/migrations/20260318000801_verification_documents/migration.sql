-- AlterTable
ALTER TABLE "Manager" ADD COLUMN     "verificationDocUrl" TEXT,
ADD COLUMN     "verificationNote" TEXT,
ADD COLUMN     "verificationStatus" TEXT;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "verificationDocUrl" TEXT,
ADD COLUMN     "verificationNote" TEXT,
ADD COLUMN     "verificationStatus" TEXT;
