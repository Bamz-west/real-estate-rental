-- CreateEnum
CREATE TYPE "PaymentFrequency" AS ENUM ('Monthly', 'Quarterly', 'Biannually', 'Annually');

-- CreateEnum
CREATE TYPE "LeaseStatus" AS ENUM ('Pending', 'Signed', 'Active', 'Expired', 'Terminated');

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "rejectionReason" TEXT,
ADD COLUMN     "resubmissionCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Lease" ADD COLUMN     "leaseStatus" "LeaseStatus" NOT NULL DEFAULT 'Pending';

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "paymentFrequency" "PaymentFrequency" NOT NULL DEFAULT 'Monthly';
