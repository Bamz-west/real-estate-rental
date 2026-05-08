-- AdminSession: tracks Cognito ID-token hashes per admin so we can enforce
-- 15-min idle / 8h absolute / 1-concurrent session limits independently of
-- Cognito's own token expiry.
CREATE TABLE "AdminSession" (
    "id" SERIAL NOT NULL,
    "adminCognitoId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "endReason" TEXT,

    CONSTRAINT "AdminSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdminSession_tokenHash_key" ON "AdminSession"("tokenHash");
CREATE INDEX "AdminSession_adminCognitoId_status_idx" ON "AdminSession"("adminCognitoId", "status");
