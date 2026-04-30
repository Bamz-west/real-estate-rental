-- DropForeignKey
ALTER TABLE "DepositClaim" DROP CONSTRAINT "DepositClaim_escrowHoldId_fkey";

-- DropForeignKey
ALTER TABLE "PropertyPayoutConfig" DROP CONSTRAINT "PropertyPayoutConfig_propertyId_fkey";

-- AlterTable
ALTER TABLE "AdminInvitation" ALTER COLUMN "ipAllowlist" DROP DEFAULT;

-- AlterTable
ALTER TABLE "UserMfa" ALTER COLUMN "backupCodesHashed" DROP DEFAULT;

-- AddForeignKey
ALTER TABLE "PropertyPayoutConfig" ADD CONSTRAINT "PropertyPayoutConfig_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DepositClaim" ADD CONSTRAINT "DepositClaim_escrowHoldId_fkey" FOREIGN KEY ("escrowHoldId") REFERENCES "EscrowHold"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
