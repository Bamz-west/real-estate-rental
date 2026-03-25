-- CreateEnum
CREATE TYPE "EmploymentStatus" AS ENUM ('Employed', 'SelfEmployed', 'Student', 'Unemployed', 'Retired');

-- CreateEnum
CREATE TYPE "LeaseTerm" AS ENUM ('Monthly', 'SixMonths', 'OneYear', 'TwoYears');

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "currentAddress" TEXT,
ADD COLUMN     "employerName" TEXT,
ADD COLUMN     "employmentStatus" "EmploymentStatus",
ADD COLUMN     "hasPets" BOOLEAN,
ADD COLUMN     "monthlyIncome" TEXT,
ADD COLUMN     "moveInDate" TIMESTAMP(3),
ADD COLUMN     "numberOfOccupants" INTEGER,
ADD COLUMN     "petDetails" TEXT,
ADD COLUMN     "preferredLeaseTerm" "LeaseTerm";
