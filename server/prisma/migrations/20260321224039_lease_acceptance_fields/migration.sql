-- AlterTable
ALTER TABLE "Lease" ADD COLUMN     "acceptedAt" TIMESTAMP(3),
ADD COLUMN     "acceptedByName" TEXT,
ADD COLUMN     "acceptedIp" TEXT;
