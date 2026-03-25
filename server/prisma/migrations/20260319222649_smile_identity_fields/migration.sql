-- AlterTable
ALTER TABLE "Manager" ADD COLUMN     "smileConfidence" DOUBLE PRECISION,
ADD COLUMN     "smileJobId" TEXT,
ADD COLUMN     "smileResultCode" TEXT,
ADD COLUMN     "smileResultText" TEXT,
ADD COLUMN     "smileUserId" TEXT;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "smileConfidence" DOUBLE PRECISION,
ADD COLUMN     "smileJobId" TEXT,
ADD COLUMN     "smileResultCode" TEXT,
ADD COLUMN     "smileResultText" TEXT,
ADD COLUMN     "smileUserId" TEXT;
