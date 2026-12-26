-- Rename the legacy "cognito" identifier columns to "auth" names.
-- These columns hold the auth provider's user id (Supabase Auth).
-- Pure renames: no data is copied, dropped or rewritten.

-- Columns
ALTER TABLE "Property" RENAME COLUMN "managerCognitoId" TO "managerAuthId";
ALTER TABLE "Property" RENAME COLUMN "landlordCognitoId" TO "landlordAuthId";
ALTER TABLE "Manager" RENAME COLUMN "cognitoId" TO "authId";
ALTER TABLE "Tenant" RENAME COLUMN "cognitoId" TO "authId";
ALTER TABLE "Landlord" RENAME COLUMN "cognitoId" TO "authId";
ALTER TABLE "OwnershipVerification" RENAME COLUMN "submittedByCognitoId" TO "submittedByAuthId";
ALTER TABLE "OwnershipVerification" RENAME COLUMN "landlordCognitoId" TO "landlordAuthId";
ALTER TABLE "Application" RENAME COLUMN "tenantCognitoId" TO "tenantAuthId";
ALTER TABLE "Lease" RENAME COLUMN "tenantCognitoId" TO "tenantAuthId";
ALTER TABLE "Booking" RENAME COLUMN "tenantCognitoId" TO "tenantAuthId";
ALTER TABLE "Refund" RENAME COLUMN "tenantCognitoId" TO "tenantAuthId";
ALTER TABLE "Admin" RENAME COLUMN "cognitoId" TO "authId";
ALTER TABLE "Review" RENAME COLUMN "tenantCognitoId" TO "tenantAuthId";
ALTER TABLE "Message" RENAME COLUMN "senderCognitoId" TO "senderAuthId";
ALTER TABLE "MaintenanceRequest" RENAME COLUMN "tenantCognitoId" TO "tenantAuthId";
ALTER TABLE "Notification" RENAME COLUMN "tenantCognitoId" TO "tenantAuthId";
ALTER TABLE "Notification" RENAME COLUMN "userCognitoId" TO "userAuthId";
ALTER TABLE "SavedSearch" RENAME COLUMN "tenantCognitoId" TO "tenantAuthId";
ALTER TABLE "PropertyView" RENAME COLUMN "viewerCognitoId" TO "viewerAuthId";
ALTER TABLE "Subscription" RENAME COLUMN "managerCognitoId" TO "managerAuthId";
ALTER TABLE "LandlordSubscription" RENAME COLUMN "landlordCognitoId" TO "landlordAuthId";
ALTER TABLE "PayoutAccount" RENAME COLUMN "cognitoId" TO "authId";
ALTER TABLE "Payout" RENAME COLUMN "recipientCognitoId" TO "recipientAuthId";
ALTER TABLE "EscrowHold" RENAME COLUMN "tenantCognitoId" TO "tenantAuthId";
ALTER TABLE "PropertyPayoutConfig" RENAME COLUMN "agentFeeRecipientCognitoId" TO "agentFeeRecipientAuthId";
ALTER TABLE "DepositClaim" RENAME COLUMN "claimantCognitoId" TO "claimantAuthId";
ALTER TABLE "MoveInInvoice" RENAME COLUMN "tenantCognitoId" TO "tenantAuthId";
ALTER TABLE "VerificationAppeal" RENAME COLUMN "cognitoId" TO "authId";
ALTER TABLE "SupportTicket" RENAME COLUMN "creatorCognitoId" TO "creatorAuthId";
ALTER TABLE "TicketReply" RENAME COLUMN "senderCognitoId" TO "senderAuthId";
ALTER TABLE "UserMfa" RENAME COLUMN "userCognitoId" TO "userAuthId";
ALTER TABLE "MfaVerification" RENAME COLUMN "userCognitoId" TO "userAuthId";
ALTER TABLE "AdminInvitation" RENAME COLUMN "cognitoId" TO "authId";
ALTER TABLE "AccountDeletion" RENAME COLUMN "cognitoId" TO "authId";
ALTER TABLE "AdminSession" RENAME COLUMN "adminCognitoId" TO "adminAuthId";

-- Indexes (including unique constraints' backing indexes)
ALTER INDEX "Property_managerCognitoId_idx" RENAME TO "Property_managerAuthId_idx";
ALTER INDEX "Property_landlordCognitoId_idx" RENAME TO "Property_landlordAuthId_idx";
ALTER INDEX "Manager_cognitoId_key" RENAME TO "Manager_authId_key";
ALTER INDEX "Tenant_cognitoId_key" RENAME TO "Tenant_authId_key";
ALTER INDEX "Landlord_cognitoId_key" RENAME TO "Landlord_authId_key";
ALTER INDEX "OwnershipVerification_landlordCognitoId_idx" RENAME TO "OwnershipVerification_landlordAuthId_idx";
ALTER INDEX "OwnershipVerification_submittedByCognitoId_idx" RENAME TO "OwnershipVerification_submittedByAuthId_idx";
ALTER INDEX "Application_tenantCognitoId_idx" RENAME TO "Application_tenantAuthId_idx";
ALTER INDEX "Lease_tenantCognitoId_idx" RENAME TO "Lease_tenantAuthId_idx";
ALTER INDEX "Booking_tenantCognitoId_idx" RENAME TO "Booking_tenantAuthId_idx";
ALTER INDEX "Refund_tenantCognitoId_idx" RENAME TO "Refund_tenantAuthId_idx";
ALTER INDEX "Admin_cognitoId_key" RENAME TO "Admin_authId_key";
ALTER INDEX "Review_propertyId_tenantCognitoId_key" RENAME TO "Review_propertyId_tenantAuthId_key";
ALTER INDEX "Message_senderCognitoId_idx" RENAME TO "Message_senderAuthId_idx";
ALTER INDEX "Notification_tenantCognitoId_isRead_idx" RENAME TO "Notification_tenantAuthId_isRead_idx";
ALTER INDEX "Notification_userCognitoId_isRead_idx" RENAME TO "Notification_userAuthId_isRead_idx";
ALTER INDEX "SavedSearch_tenantCognitoId_idx" RENAME TO "SavedSearch_tenantAuthId_idx";
ALTER INDEX "Subscription_managerCognitoId_idx" RENAME TO "Subscription_managerAuthId_idx";
ALTER INDEX "LandlordSubscription_landlordCognitoId_idx" RENAME TO "LandlordSubscription_landlordAuthId_idx";
ALTER INDEX "PayoutAccount_cognitoId_idx" RENAME TO "PayoutAccount_authId_idx";
ALTER INDEX "PayoutAccount_cognitoId_userType_key" RENAME TO "PayoutAccount_authId_userType_key";
ALTER INDEX "Payout_recipientCognitoId_idx" RENAME TO "Payout_recipientAuthId_idx";
ALTER INDEX "EscrowHold_tenantCognitoId_idx" RENAME TO "EscrowHold_tenantAuthId_idx";
ALTER INDEX "DepositClaim_claimantCognitoId_idx" RENAME TO "DepositClaim_claimantAuthId_idx";
ALTER INDEX "MoveInInvoice_tenantCognitoId_idx" RENAME TO "MoveInInvoice_tenantAuthId_idx";
ALTER INDEX "VerificationAppeal_cognitoId_idx" RENAME TO "VerificationAppeal_authId_idx";
ALTER INDEX "SupportTicket_creatorCognitoId_idx" RENAME TO "SupportTicket_creatorAuthId_idx";
ALTER INDEX "UserMfa_userCognitoId_key" RENAME TO "UserMfa_userAuthId_key";
ALTER INDEX "MfaVerification_userCognitoId_verifiedAt_idx" RENAME TO "MfaVerification_userAuthId_verifiedAt_idx";
ALTER INDEX "AccountDeletion_cognitoId_idx" RENAME TO "AccountDeletion_authId_idx";
ALTER INDEX "AdminSession_adminCognitoId_status_idx" RENAME TO "AdminSession_adminAuthId_status_idx";

-- Foreign keys
ALTER TABLE "Property" RENAME CONSTRAINT "Property_managerCognitoId_fkey" TO "Property_managerAuthId_fkey";
ALTER TABLE "Property" RENAME CONSTRAINT "Property_landlordCognitoId_fkey" TO "Property_landlordAuthId_fkey";
ALTER TABLE "OwnershipVerification" RENAME CONSTRAINT "OwnershipVerification_landlordCognitoId_fkey" TO "OwnershipVerification_landlordAuthId_fkey";
ALTER TABLE "Application" RENAME CONSTRAINT "Application_tenantCognitoId_fkey" TO "Application_tenantAuthId_fkey";
ALTER TABLE "Lease" RENAME CONSTRAINT "Lease_tenantCognitoId_fkey" TO "Lease_tenantAuthId_fkey";
ALTER TABLE "Booking" RENAME CONSTRAINT "Booking_tenantCognitoId_fkey" TO "Booking_tenantAuthId_fkey";
ALTER TABLE "Review" RENAME CONSTRAINT "Review_tenantCognitoId_fkey" TO "Review_tenantAuthId_fkey";
ALTER TABLE "MaintenanceRequest" RENAME CONSTRAINT "MaintenanceRequest_tenantCognitoId_fkey" TO "MaintenanceRequest_tenantAuthId_fkey";
ALTER TABLE "Notification" RENAME CONSTRAINT "Notification_tenantCognitoId_fkey" TO "Notification_tenantAuthId_fkey";
ALTER TABLE "SavedSearch" RENAME CONSTRAINT "SavedSearch_tenantCognitoId_fkey" TO "SavedSearch_tenantAuthId_fkey";
ALTER TABLE "Subscription" RENAME CONSTRAINT "Subscription_managerCognitoId_fkey" TO "Subscription_managerAuthId_fkey";
ALTER TABLE "LandlordSubscription" RENAME CONSTRAINT "LandlordSubscription_landlordCognitoId_fkey" TO "LandlordSubscription_landlordAuthId_fkey";

-- One-time cleanup: remove the placeholder admins that older versions of
-- prisma/seed.ts inserted (auth ids "adm-cog-001" … "adm-cog-006"). They never
-- had a login, and an active placeholder SuperAdmin blocks
-- scripts/bootstrap-super-admin.ts. Real admins have Supabase UUIDs and are
-- never matched. On a database that was never seeded this deletes nothing.
UPDATE "Landlord"      SET "assignedOpsAgentId" = NULL WHERE "assignedOpsAgentId" IN (SELECT "id" FROM "Admin" WHERE "authId" LIKE 'adm-cog-%');
UPDATE "Report"        SET "assignedAdminId"    = NULL WHERE "assignedAdminId"    IN (SELECT "id" FROM "Admin" WHERE "authId" LIKE 'adm-cog-%');
UPDATE "SupportTicket" SET "assignedAdminId"    = NULL WHERE "assignedAdminId"    IN (SELECT "id" FROM "Admin" WHERE "authId" LIKE 'adm-cog-%');
DELETE FROM "AdminAction"     WHERE "adminId" IN (SELECT "id" FROM "Admin" WHERE "authId" LIKE 'adm-cog-%');
DELETE FROM "AdminSession"    WHERE "adminAuthId" LIKE 'adm-cog-%';
DELETE FROM "MfaVerification" WHERE "userAuthId"  LIKE 'adm-cog-%';
DELETE FROM "UserMfa"         WHERE "userAuthId"  LIKE 'adm-cog-%';
DELETE FROM "Admin"           WHERE "authId"      LIKE 'adm-cog-%';
