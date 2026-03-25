-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "fraudFlags" TEXT[],
ADD COLUMN     "fraudScore" DOUBLE PRECISION;
