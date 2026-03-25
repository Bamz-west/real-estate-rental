/*
  Warnings:

  - The values [Dishwasher,HardwoodFloors,WalkInClosets] on the enum `Amenity` will be removed. If these variants are still used in the database, this will fail.
  - The values [Heating,CableReady,SatelliteTV,DoubleVanities,TubShower,SprinklerSystem] on the enum `Highlight` will be removed. If these variants are still used in the database, this will fail.
  - The values [Tinyhouse,Townhouse,Cottage] on the enum `PropertyType` will be removed. If these variants are still used in the database, this will fail.
  - A unique constraint covering the columns `[reference]` on the table `Payment` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "ListingStatus" AS ENUM ('Draft', 'PendingReview', 'Approved', 'Rejected', 'Live', 'Suspended', 'Removed');

-- CreateEnum
CREATE TYPE "AdminRole" AS ENUM ('SuperAdmin', 'ContentModerator', 'SupportAgent', 'FinanceAdmin');

-- CreateEnum
CREATE TYPE "ReportCategory" AS ENUM ('FakeListing', 'ScamAgent', 'WrongInformation', 'Harassment', 'PriceManipulation', 'Other');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('Open', 'Investigating', 'Resolved', 'Dismissed');

-- CreateEnum
CREATE TYPE "MaintenanceStatus" AS ENUM ('Submitted', 'Acknowledged', 'InProgress', 'Completed', 'Cancelled');

-- CreateEnum
CREATE TYPE "MaintenancePriority" AS ENUM ('Low', 'Medium', 'High', 'Emergency');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('ApplicationUpdate', 'PaymentReminder', 'PaymentReceived', 'LeaseExpiring', 'NewMessage', 'ListingApproved', 'ListingRejected', 'ReportUpdate', 'SystemAlert');

-- AlterEnum
BEGIN;
CREATE TYPE "Amenity_new" AS ENUM ('Generator', 'BoreholeWater', 'SecurityGuard', 'TiledFloors', 'POPCeiling', 'PrepaidMeter', 'CCTV', 'BoyQuarter', 'GatedEstate', 'Serviced', 'AirConditioning', 'WasherDryer', 'HighSpeedInternet', 'WiFi', 'Gym', 'Pool', 'Parking', 'PetsAllowed', 'Microwave', 'Refrigerator', 'Balcony', 'FurnishedKitchen');
ALTER TABLE "Property" ALTER COLUMN "amenities" TYPE "Amenity_new"[] USING ("amenities"::text::"Amenity_new"[]);
ALTER TYPE "Amenity" RENAME TO "Amenity_old";
ALTER TYPE "Amenity_new" RENAME TO "Amenity";
DROP TYPE "Amenity_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "Highlight_new" AS ENUM ('HighSpeedInternetAccess', 'WasherDryer', 'AirConditioning', 'CloseToTransit', 'GreatView', 'QuietNeighborhood', 'RecentlyRenovated', 'SmokeFree', 'Intercom', 'TiledFloors', 'MarbleFinish', 'PopCeiling', 'AllRoomsEnSuite', 'FamilyFriendly', 'GatedCompound', 'EstateLiving', 'WaterFrontView', 'SereneEnvironment', 'AmpleParking', 'FittedKitchen');
ALTER TABLE "Property" ALTER COLUMN "highlights" TYPE "Highlight_new"[] USING ("highlights"::text::"Highlight_new"[]);
ALTER TYPE "Highlight" RENAME TO "Highlight_old";
ALTER TYPE "Highlight_new" RENAME TO "Highlight";
DROP TYPE "Highlight_old";
COMMIT;

-- AlterEnum
BEGIN;
CREATE TYPE "PropertyType_new" AS ENUM ('SelfContain', 'MiniFlat', 'Flat', 'Apartment', 'Duplex', 'Terrace', 'Bungalow', 'Penthouse', 'Villa', 'SharedApartment', 'BQ', 'Rooms');
ALTER TABLE "Property" ALTER COLUMN "propertyType" TYPE "PropertyType_new" USING ("propertyType"::text::"PropertyType_new");
ALTER TYPE "PropertyType" RENAME TO "PropertyType_old";
ALTER TYPE "PropertyType_new" RENAME TO "PropertyType";
DROP TYPE "PropertyType_old";
COMMIT;

-- AlterTable
ALTER TABLE "Manager" ADD COLUMN     "agencyLicense" TEXT,
ADD COLUMN     "agencyName" TEXT,
ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "isVerified" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "paymentMethod" TEXT,
ADD COLUMN     "reference" TEXT,
ALTER COLUMN "paymentDate" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "agencyFee" DOUBLE PRECISION,
ADD COLUMN     "areaInSqm" DOUBLE PRECISION,
ADD COLUMN     "documentUrls" TEXT[],
ADD COLUMN     "isFurnished" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isServiced" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "legalFee" DOUBLE PRECISION,
ADD COLUMN     "neighborhood" TEXT,
ADD COLUMN     "pricePerAnnum" DOUBLE PRECISION,
ADD COLUMN     "rejectionReason" TEXT,
ADD COLUMN     "serviceFee" DOUBLE PRECISION,
ADD COLUMN     "status" "ListingStatus" NOT NULL DEFAULT 'Draft',
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedBy" INTEGER;

-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "isVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ninVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "rentScore" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "Admin" (
    "id" SERIAL NOT NULL,
    "cognitoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "AdminRole" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Admin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAction" (
    "id" SERIAL NOT NULL,
    "adminId" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" SERIAL NOT NULL,
    "category" "ReportCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'Open',
    "priority" INTEGER NOT NULL DEFAULT 0,
    "propertyId" INTEGER,
    "reportedUserId" TEXT,
    "reporterUserId" TEXT NOT NULL,
    "assignedAdminId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolution" TEXT,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" SERIAL NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "propertyId" INTEGER NOT NULL,
    "tenantCognitoId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" SERIAL NOT NULL,
    "propertyId" INTEGER,
    "participant1" TEXT NOT NULL,
    "participant2" TEXT NOT NULL,
    "lastMessage" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" SERIAL NOT NULL,
    "conversationId" INTEGER NOT NULL,
    "senderCognitoId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaintenanceRequest" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "priority" "MaintenancePriority" NOT NULL DEFAULT 'Medium',
    "status" "MaintenanceStatus" NOT NULL DEFAULT 'Submitted',
    "propertyId" INTEGER NOT NULL,
    "tenantCognitoId" TEXT NOT NULL,
    "photoUrls" TEXT[],
    "estimatedCost" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "MaintenanceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" SERIAL NOT NULL,
    "tenantCognitoId" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedSearch" (
    "id" SERIAL NOT NULL,
    "tenantCognitoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "filters" JSONB NOT NULL,
    "isAlertEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedSearch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PropertyView" (
    "id" SERIAL NOT NULL,
    "propertyId" INTEGER NOT NULL,
    "viewerIp" TEXT,
    "viewerCognitoId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PropertyView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Admin_cognitoId_key" ON "Admin"("cognitoId");

-- CreateIndex
CREATE UNIQUE INDEX "Admin_email_key" ON "Admin"("email");

-- CreateIndex
CREATE INDEX "AdminAction_targetType_targetId_idx" ON "AdminAction"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "AdminAction_adminId_idx" ON "AdminAction"("adminId");

-- CreateIndex
CREATE INDEX "Report_status_idx" ON "Report"("status");

-- CreateIndex
CREATE INDEX "Report_propertyId_idx" ON "Report"("propertyId");

-- CreateIndex
CREATE UNIQUE INDEX "Review_propertyId_tenantCognitoId_key" ON "Review"("propertyId", "tenantCognitoId");

-- CreateIndex
CREATE INDEX "Conversation_participant1_idx" ON "Conversation"("participant1");

-- CreateIndex
CREATE INDEX "Conversation_participant2_idx" ON "Conversation"("participant2");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_participant1_participant2_propertyId_key" ON "Conversation"("participant1", "participant2", "propertyId");

-- CreateIndex
CREATE INDEX "Message_conversationId_idx" ON "Message"("conversationId");

-- CreateIndex
CREATE INDEX "Message_senderCognitoId_idx" ON "Message"("senderCognitoId");

-- CreateIndex
CREATE INDEX "MaintenanceRequest_propertyId_idx" ON "MaintenanceRequest"("propertyId");

-- CreateIndex
CREATE INDEX "MaintenanceRequest_status_idx" ON "MaintenanceRequest"("status");

-- CreateIndex
CREATE INDEX "Notification_tenantCognitoId_isRead_idx" ON "Notification"("tenantCognitoId", "isRead");

-- CreateIndex
CREATE INDEX "SavedSearch_tenantCognitoId_idx" ON "SavedSearch"("tenantCognitoId");

-- CreateIndex
CREATE INDEX "PropertyView_propertyId_idx" ON "PropertyView"("propertyId");

-- CreateIndex
CREATE INDEX "PropertyView_createdAt_idx" ON "PropertyView"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");

-- CreateIndex
CREATE INDEX "Property_status_idx" ON "Property"("status");

-- CreateIndex
CREATE INDEX "Property_neighborhood_idx" ON "Property"("neighborhood");

-- CreateIndex
CREATE INDEX "Property_propertyType_idx" ON "Property"("propertyType");

-- CreateIndex
CREATE INDEX "Property_managerCognitoId_idx" ON "Property"("managerCognitoId");

-- AddForeignKey
ALTER TABLE "AdminAction" ADD CONSTRAINT "AdminAction_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_assignedAdminId_fkey" FOREIGN KEY ("assignedAdminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_tenantCognitoId_fkey" FOREIGN KEY ("tenantCognitoId") REFERENCES "Tenant"("cognitoId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceRequest" ADD CONSTRAINT "MaintenanceRequest_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaintenanceRequest" ADD CONSTRAINT "MaintenanceRequest_tenantCognitoId_fkey" FOREIGN KEY ("tenantCognitoId") REFERENCES "Tenant"("cognitoId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_tenantCognitoId_fkey" FOREIGN KEY ("tenantCognitoId") REFERENCES "Tenant"("cognitoId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearch" ADD CONSTRAINT "SavedSearch_tenantCognitoId_fkey" FOREIGN KEY ("tenantCognitoId") REFERENCES "Tenant"("cognitoId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PropertyView" ADD CONSTRAINT "PropertyView_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
