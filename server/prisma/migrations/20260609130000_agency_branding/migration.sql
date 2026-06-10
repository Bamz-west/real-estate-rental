-- Agency branding (manager Agency+ tier): logo + accent colour shown on listings.
ALTER TABLE "Manager" ADD COLUMN IF NOT EXISTS "agencyLogoUrl" TEXT;
ALTER TABLE "Manager" ADD COLUMN IF NOT EXISTS "agencyBrandColor" TEXT;
