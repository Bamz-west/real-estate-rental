-- AlterTable
ALTER TABLE "Lease" ADD COLUMN     "renewalNote" TEXT,
ADD COLUMN     "renewalRent" DOUBLE PRECISION,
ADD COLUMN     "renewalStatus" TEXT;
