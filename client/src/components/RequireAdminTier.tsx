"use client";

import { useGetAuthUserQuery } from "@/state/api";
import { AdminTier, tierLabel } from "@/lib/adminTiers";
import { ShieldAlert } from "lucide-react";
import Link from "next/link";

interface Props {
  allowed: AdminTier[];
  children: React.ReactNode;
}

const RequireAdminTier = ({ allowed, children }: Props) => {
  const { data: authUser, isLoading } = useGetAuthUserQuery();

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-8 h-8 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
      </div>
    );
  }

  const tier = (authUser?.userInfo as { role?: AdminTier } | undefined)?.role;
  const allowedSet = new Set<AdminTier>(allowed);
  const ok = tier && allowedSet.has(tier);

  if (!ok) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-8">
        <div className="max-w-md text-center bg-card border border-border/50 rounded-xl p-8 shadow-sm">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-amber-100 dark:bg-amber-950/40 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6 text-amber-600" />
          </div>
          <h2 className="text-lg font-semibold text-foreground mb-2">Section restricted</h2>
          <p className="text-sm text-muted-foreground mb-4">
            Your account ({tierLabel(tier)}) doesn&apos;t have access to this section. Reach out to a SuperAdmin
            if you need this permission expanded.
          </p>
          <Link
            href="/admin/dashboard"
            className="inline-block text-sm font-medium text-primary-700 hover:underline"
          >
            Return to dashboard
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default RequireAdminTier;
