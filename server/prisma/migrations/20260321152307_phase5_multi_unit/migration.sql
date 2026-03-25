-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "unitsRequested" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Lease" ADD COLUMN     "unitNumbers" TEXT,
ADD COLUMN     "unitsLeased" INTEGER NOT NULL DEFAULT 1;
