-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('Pending', 'Sent', 'Completed', 'Failed');

-- CreateEnum
CREATE TYPE "EscrowType" AS ENUM ('SecurityDeposit', 'CautionDeposit');

-- CreateEnum
CREATE TYPE "EscrowStatus" AS ENUM ('Held', 'Released', 'PartialRelease');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('Pending', 'Paid', 'PartiallyPaid');

-- CreateTable
CREATE TABLE "PayoutAccount" (
    "id" SERIAL NOT NULL,
    "cognitoId" TEXT NOT NULL,
    "userType" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "paystackSubaccountCode" TEXT,
    "paystackRecipientCode" TEXT,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayoutAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentSplit" (
    "id" SERIAL NOT NULL,
    "propertyId" INTEGER NOT NULL,
    "havynPercentage" DOUBLE PRECISION NOT NULL DEFAULT 3.0,
    "agentPercentage" DOUBLE PRECISION NOT NULL DEFAULT 10.0,
    "landlordPercentage" DOUBLE PRECISION NOT NULL DEFAULT 87.0,
    "paystackSplitGroupCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentSplit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payout" (
    "id" SERIAL NOT NULL,
    "paymentId" INTEGER,
    "bookingId" INTEGER,
    "recipientCognitoId" TEXT NOT NULL,
    "recipientType" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "feeType" TEXT NOT NULL,
    "paystackTransferRef" TEXT,
    "status" "PayoutStatus" NOT NULL DEFAULT 'Pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EscrowHold" (
    "id" SERIAL NOT NULL,
    "leaseId" INTEGER,
    "bookingId" INTEGER,
    "tenantCognitoId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "type" "EscrowType" NOT NULL,
    "status" "EscrowStatus" NOT NULL DEFAULT 'Held',
    "releasedAmount" DOUBLE PRECISION,
    "deductionAmount" DOUBLE PRECISION,
    "deductionReason" TEXT,
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EscrowHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MoveInInvoice" (
    "id" SERIAL NOT NULL,
    "leaseId" INTEGER NOT NULL,
    "tenantCognitoId" TEXT NOT NULL,
    "rentAmount" DOUBLE PRECISION NOT NULL,
    "agencyFee" DOUBLE PRECISION,
    "legalFee" DOUBLE PRECISION,
    "serviceFee" DOUBLE PRECISION,
    "securityDeposit" DOUBLE PRECISION,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'Pending',
    "paystackReference" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MoveInInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PayoutAccount_paystackSubaccountCode_key" ON "PayoutAccount"("paystackSubaccountCode");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutAccount_paystackRecipientCode_key" ON "PayoutAccount"("paystackRecipientCode");

-- CreateIndex
CREATE INDEX "PayoutAccount_cognitoId_idx" ON "PayoutAccount"("cognitoId");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutAccount_cognitoId_userType_key" ON "PayoutAccount"("cognitoId", "userType");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentSplit_propertyId_key" ON "PaymentSplit"("propertyId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentSplit_paystackSplitGroupCode_key" ON "PaymentSplit"("paystackSplitGroupCode");

-- CreateIndex
CREATE UNIQUE INDEX "Payout_paystackTransferRef_key" ON "Payout"("paystackTransferRef");

-- CreateIndex
CREATE INDEX "Payout_recipientCognitoId_idx" ON "Payout"("recipientCognitoId");

-- CreateIndex
CREATE INDEX "Payout_status_idx" ON "Payout"("status");

-- CreateIndex
CREATE INDEX "EscrowHold_tenantCognitoId_idx" ON "EscrowHold"("tenantCognitoId");

-- CreateIndex
CREATE INDEX "EscrowHold_status_idx" ON "EscrowHold"("status");

-- CreateIndex
CREATE UNIQUE INDEX "MoveInInvoice_paystackReference_key" ON "MoveInInvoice"("paystackReference");

-- CreateIndex
CREATE INDEX "MoveInInvoice_tenantCognitoId_idx" ON "MoveInInvoice"("tenantCognitoId");

-- CreateIndex
CREATE INDEX "MoveInInvoice_status_idx" ON "MoveInInvoice"("status");

-- AddForeignKey
ALTER TABLE "PaymentSplit" ADD CONSTRAINT "PaymentSplit_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EscrowHold" ADD CONSTRAINT "EscrowHold_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EscrowHold" ADD CONSTRAINT "EscrowHold_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MoveInInvoice" ADD CONSTRAINT "MoveInInvoice_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
