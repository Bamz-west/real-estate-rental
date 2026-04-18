-- CreateEnum
CREATE TYPE "MaritalStatus" AS ENUM ('Single', 'Married', 'Divorced', 'Widowed', 'Other');

-- AlterTable
ALTER TABLE "Application" ADD COLUMN "maritalStatus" "MaritalStatus";
