-- Third-party 360°/VR walkthrough URL (Kuula, Matterport, …). Nullable: the
-- overwhelming majority of listings will never have one.
ALTER TABLE "Property" ADD COLUMN IF NOT EXISTS "virtualTourUrl" TEXT;
