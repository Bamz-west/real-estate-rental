-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "viewedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Manager" ADD COLUMN     "profileImageUrl" TEXT;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "profileImageUrl" TEXT;
