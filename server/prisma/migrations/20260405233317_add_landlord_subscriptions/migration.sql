-- CreateEnum
CREATE TYPE "LandlordPlan" AS ENUM ('Basic', 'Professional', 'Portfolio');

-- CreateTable
CREATE TABLE "LandlordSubscription" (
    "id" SERIAL NOT NULL,
    "landlordCognitoId" TEXT NOT NULL,
    "plan" "LandlordPlan" NOT NULL,
    "status" "SubscriptionStatus" NOT NULL,
    "paystackSubCode" TEXT,
    "paystackCustomerCode" TEXT,
    "paystackPlanCode" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "featuredListingsUsed" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LandlordSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LandlordSubscription_landlordCognitoId_idx" ON "LandlordSubscription"("landlordCognitoId");

-- CreateIndex
CREATE INDEX "LandlordSubscription_status_idx" ON "LandlordSubscription"("status");

-- AddForeignKey
ALTER TABLE "LandlordSubscription" ADD CONSTRAINT "LandlordSubscription_landlordCognitoId_fkey" FOREIGN KEY ("landlordCognitoId") REFERENCES "Landlord"("cognitoId") ON DELETE RESTRICT ON UPDATE CASCADE;
