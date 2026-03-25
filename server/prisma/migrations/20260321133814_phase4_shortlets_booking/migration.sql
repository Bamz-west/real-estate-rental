-- CreateEnum
CREATE TYPE "ListingMode" AS ENUM ('LongTerm', 'Shortlet', 'Both');

-- CreateEnum
CREATE TYPE "CancellationPolicy" AS ENUM ('Flexible', 'Moderate', 'Strict', 'NonRefundable');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('Pending', 'Confirmed', 'CheckedIn', 'Completed', 'Cancelled');

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "cancellationPolicy" "CancellationPolicy",
ADD COLUMN     "cautionDeposit" DOUBLE PRECISION,
ADD COLUMN     "checkInTime" TEXT,
ADD COLUMN     "checkOutTime" TEXT,
ADD COLUMN     "cleaningFee" DOUBLE PRECISION,
ADD COLUMN     "houseRules" TEXT,
ADD COLUMN     "instantBook" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "listingMode" "ListingMode" NOT NULL DEFAULT 'LongTerm',
ADD COLUMN     "maxNights" INTEGER DEFAULT 30,
ADD COLUMN     "minNights" INTEGER DEFAULT 1,
ADD COLUMN     "nightlyPrice" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "Booking" (
    "id" SERIAL NOT NULL,
    "propertyId" INTEGER NOT NULL,
    "tenantCognitoId" TEXT NOT NULL,
    "checkIn" TIMESTAMP(3) NOT NULL,
    "checkOut" TIMESTAMP(3) NOT NULL,
    "nights" INTEGER NOT NULL,
    "guests" INTEGER NOT NULL DEFAULT 1,
    "unitsBooked" INTEGER NOT NULL DEFAULT 1,
    "nightlyRate" DOUBLE PRECISION NOT NULL,
    "cleaningFee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cautionDeposit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'Pending',
    "paymentReference" TEXT,
    "cancellationReason" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "refundAmount" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Booking_paymentReference_key" ON "Booking"("paymentReference");

-- CreateIndex
CREATE INDEX "Booking_propertyId_idx" ON "Booking"("propertyId");

-- CreateIndex
CREATE INDEX "Booking_tenantCognitoId_idx" ON "Booking"("tenantCognitoId");

-- CreateIndex
CREATE INDEX "Booking_status_idx" ON "Booking"("status");

-- CreateIndex
CREATE INDEX "Booking_checkIn_checkOut_idx" ON "Booking"("checkIn", "checkOut");

-- CreateIndex
CREATE INDEX "Property_listingMode_idx" ON "Property"("listingMode");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_tenantCognitoId_fkey" FOREIGN KEY ("tenantCognitoId") REFERENCES "Tenant"("cognitoId") ON DELETE RESTRICT ON UPDATE CASCADE;
