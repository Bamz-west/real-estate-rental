"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import OwnershipReview from "@/components/OwnershipReview";

// Top-level admin Ownership tab — promoted out of the Ops Console so the
// ownership/authority compliance workflow has its own home and scales
// independently of day-to-day property operations.
const AdminOwnershipPage = () => (
  <RequireAdminTier allowed={["SuperAdmin", "Admin"]}>
    <OwnershipReview />
  </RequireAdminTier>
);

export default AdminOwnershipPage;
