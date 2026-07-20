"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import RequireAdminTier from "@/components/RequireAdminTier";
import OpsCommandBar from "@/components/ops/OpsCommandBar";
import { cn } from "@/lib/utils";
import { NAVBAR_HEIGHT } from "@/lib/constants";
import { useGetAuthUserQuery } from "@/state/api";
import { LayoutDashboard, Building, FileText, ScrollText, Wrench, CalendarDays, Contact, RefreshCw, Users } from "lucide-react";

const TABS = [
  { label: "Overview", href: "/admin/ops", icon: LayoutDashboard, exact: true },
  { label: "Landlords", href: "/admin/ops/landlords", icon: Contact },
  { label: "Properties", href: "/admin/ops/properties", icon: Building },
  { label: "Applications", href: "/admin/ops/applications", icon: FileText },
  { label: "Leases", href: "/admin/ops/leases", icon: ScrollText },
  { label: "Renewals", href: "/admin/ops/renewals", icon: RefreshCw },
  { label: "Maintenance", href: "/admin/ops/maintenance", icon: Wrench },
  { label: "Bookings", href: "/admin/ops/bookings", icon: CalendarDays },
];

// Governance view (staff performance + revenue) — Super/Admin only.
const TEAM_TAB = { label: "Team", href: "/admin/ops/team", icon: Users, exact: false };

export default function OpsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data: authUser } = useGetAuthUserQuery();
  const tier = (authUser?.userInfo as { role?: string } | undefined)?.role;
  const tabs = tier === "SuperAdmin" || tier === "Admin" ? [...TABS, TEAM_TAB] : TABS;

  return (
    <RequireAdminTier allowed={["SuperAdmin", "Admin", "PropertyOps"]}>
      <div className="min-h-full">
        {/* Section header + sub-nav */}
        <div className="sticky z-10 bg-background/80 backdrop-blur border-b border-border/50" style={{ top: `${NAVBAR_HEIGHT}px` }}>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-primary-700 flex items-center justify-center">
                <Building className="w-4 h-4 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-foreground leading-tight">Ops Console</h1>
                <p className="text-xs text-muted-foreground">Havyn-managed property operations</p>
              </div>
              <div className="ml-auto">
                <OpsCommandBar />
              </div>
            </div>
            <nav className="flex gap-1 mt-4 -mb-px overflow-x-auto">
              {tabs.map((t) => {
                const active = t.exact ? pathname === t.href : pathname.startsWith(t.href);
                return (
                  <Link
                    key={t.href}
                    href={t.href}
                    className={cn(
                      "flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors",
                      active
                        ? "border-primary-700 text-primary-700 dark:text-primary-300 dark:border-primary-300"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <t.icon className="w-4 h-4" />
                    {t.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">{children}</div>
      </div>
    </RequireAdminTier>
  );
}
