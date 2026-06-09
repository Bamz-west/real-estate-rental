-- Ops Console scalability: index the heavily-filtered operational tables so the
-- Havyn-managed queues stay fast as the portfolio grows across many landlords.
-- All additive and idempotent.

CREATE INDEX IF NOT EXISTS "Application_propertyId_status_idx" ON "Application" ("propertyId", "status");
CREATE INDEX IF NOT EXISTS "Application_status_idx" ON "Application" ("status");
CREATE INDEX IF NOT EXISTS "Application_tenantCognitoId_idx" ON "Application" ("tenantCognitoId");

CREATE INDEX IF NOT EXISTS "Lease_propertyId_leaseStatus_idx" ON "Lease" ("propertyId", "leaseStatus");
CREATE INDEX IF NOT EXISTS "Lease_leaseStatus_idx" ON "Lease" ("leaseStatus");
CREATE INDEX IF NOT EXISTS "Lease_tenantCognitoId_idx" ON "Lease" ("tenantCognitoId");
