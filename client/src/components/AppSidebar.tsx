"use client";

import { usePathname } from "next/navigation";
import { Sidebar, SidebarContent, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "./ui/sidebar";
import { Building, FileText, Heart, Home, Menu, Settings, X, LayoutDashboard, Users, AlertTriangle, MessageSquare, Wrench, Search, CreditCard, RefreshCw, Bell, ShieldAlert, CalendarDays, Shield, UserCheck, Wallet, DollarSign, Receipt, Plus, RotateCcw, Headset, LifeBuoy, ScrollText, ScanEye, ShieldCheck, UserCog, TrendingUp } from "lucide-react";
import { NAVBAR_HEIGHT } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { AdminTier, canAccessAdminRoute, tierLabel } from "@/lib/adminTiers";
import Link from "next/link";

const AppSidebar = ({ userType, adminTier }: AppSidebarProps) => {
    const pathname = usePathname();
    const { toggleSidebar, open } = useSidebar();

    const adminLinksAll = [
        { icon: LayoutDashboard, label: "Dashboard", href: "/admin/dashboard" },
        { icon: Wrench, label: "Ops Console", href: "/admin/ops" },
        { icon: Building, label: "Listings", href: "/admin/listings" },
        { icon: Shield, label: "Ownership", href: "/admin/ownership" },
        { icon: Users, label: "Users", href: "/admin/users" },
        { icon: CreditCard, label: "Subscriptions", href: "/admin/subscriptions" },
        { icon: ShieldAlert, label: "Fraud Detection", href: "/admin/fraud" },
        { icon: Wallet, label: "Finance", href: "/admin/finance" },
        { icon: RotateCcw, label: "Refunds", href: "/admin/refunds" },
        { icon: AlertTriangle, label: "Reports", href: "/admin/reports" },
        { icon: Headset, label: "Support", href: "/admin/support" },
        { icon: UserCog, label: "Admins", href: "/admin/admins" },
        { icon: ShieldCheck, label: "Four-Eyes Queue", href: "/admin/four-eyes" },
        { icon: ScanEye, label: "Audit Log", href: "/admin/audit" },
        { icon: Settings, label: "Platform Settings", href: "/admin/settings" },
    ];

    // PropertyOps is a dedicated ops console: ops-only navigation, walled off
    // from the platform admin surface.
    const opsLinks = [
        { icon: LayoutDashboard, label: "Overview", href: "/admin/ops" },
        { icon: UserCheck, label: "Landlords", href: "/admin/ops/landlords" },
        { icon: Building, label: "Properties", href: "/admin/ops/properties" },
        { icon: FileText, label: "Applications", href: "/admin/ops/applications" },
        { icon: ScrollText, label: "Leases", href: "/admin/ops/leases" },
        { icon: Wrench, label: "Maintenance", href: "/admin/ops/maintenance" },
        { icon: CalendarDays, label: "Bookings", href: "/admin/ops/bookings" },
    ];

    const navLinks =
        userType === "admin"
        ? adminTier === "PropertyOps"
            ? opsLinks
            : adminLinksAll.filter((link) => canAccessAdminRoute(adminTier, link.href))
        : userType === "landlord"
        ? [
            { icon: Building, label: "Properties", href: "/landlords/properties" },
            { icon: Plus, label: "Add Property", href: "/landlords/newproperty" },
            { icon: Shield, label: "Ownership", href: "/landlords/ownership" },
            { icon: ShieldCheck, label: "Management", href: "/landlords/agents" },
            { icon: TrendingUp, label: "Analytics", href: "/landlords/analytics" },
            { icon: DollarSign, label: "Earnings", href: "/landlords/earnings" },
            { icon: Wallet, label: "Bank Account", href: "/landlords/bank-account" },
            { icon: CreditCard, label: "Subscription", href: "/landlords/subscription" },
            { icon: MessageSquare, label: "Messages", href: "/messages" },
            { icon: Bell, label: "Notifications", href: "/notifications" },
            { icon: LifeBuoy, label: "Support", href: "/landlords/support" },
            { icon: Settings, label: "Settings", href: "/landlords/settings" },
        ] : userType === "manager"
        ? [
            { icon: Building, label: "Properties", href: "/managers/properties" },
            { icon: Shield, label: "Ownership", href: "/managers/ownership" },
            { icon: FileText, label: "Applications", href: "/managers/applications" },
            { icon: ScrollText, label: "Leases", href: "/managers/leases" },
            { icon: CalendarDays, label: "Bookings", href: "/managers/bookings" },
            { icon: Wrench, label: "Maintenance", href: "/managers/maintenance" },
            { icon: RefreshCw, label: "Renewals", href: "/managers/renewals" },
            { icon: TrendingUp, label: "Analytics", href: "/managers/analytics" },
            { icon: DollarSign, label: "Earnings", href: "/managers/earnings" },
            { icon: Wallet, label: "Bank Account", href: "/managers/bank-account" },
            { icon: CreditCard, label: "Subscription", href: "/managers/subscription" },
            { icon: MessageSquare, label: "Messages", href: "/messages" },
            { icon: Bell, label: "Notifications", href: "/notifications" },
            { icon: LifeBuoy, label: "Support", href: "/managers/support" },
            { icon: Settings, label: "Settings", href: "/managers/settings" },
        ] : [
            { icon: Heart, label: "Favorites", href: "/tenants/favorites" },
            { icon: FileText, label: "Applications", href: "/tenants/applications" },
            { icon: Home, label: "Residences", href: "/tenants/residences" },
            { icon: CalendarDays, label: "Bookings", href: "/tenants/bookings" },
            { icon: CreditCard, label: "Billing", href: "/tenants/billing" },
            { icon: Receipt, label: "Invoices", href: "/tenants/invoices" },
            { icon: RotateCcw, label: "Refunds", href: "/tenants/refunds" },
            { icon: RefreshCw, label: "Leases", href: "/tenants/leases" },
            { icon: Wrench, label: "Maintenance", href: "/tenants/maintenance" },
            { icon: Search, label: "Saved Searches", href: "/tenants/saved-searches" },
            { icon: MessageSquare, label: "Messages", href: "/messages" },
            { icon: Bell, label: "Notifications", href: "/notifications" },
            { icon: LifeBuoy, label: "Support", href: "/tenants/support" },
            { icon: Settings, label: "Settings", href: "/tenants/settings" },
        ]

    return (
        <Sidebar
            collapsible="icon"
            className="sticky bg-sidebar border-r border-sidebar-border"
            style={{
                top: `${NAVBAR_HEIGHT}px`,
                height: `calc(100vh - ${NAVBAR_HEIGHT}px)`
            }}
        >
            <SidebarHeader>
                <SidebarMenu>
                    <SidebarMenuItem>
                        <div
                            className={cn(
                                "flex min-h-[56px] w-full items-center pt-3 mb-3 gap-4",
                                open ? "justify-between px-6" : "justify-center"
                            )}
                        >
                            {open ? (
                                <>
                                    <h1 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                                        {userType === "admin"
                                            ? (adminTier ? tierLabel(adminTier) : "Admin")
                                            : userType === "manager" ? "Manager" : userType === "landlord" ? "Landlord" : "Dashboard"}
                                    </h1>

                                    <button
                                        className="hover:bg-accent p-2 rounded-xl transition-colors"
                                        onClick={() => toggleSidebar()}
                                    >
                                        <X className="h-4 w-4 text-muted-foreground" />
                                    </button>
                                </>
                            ) : (
                                <button
                                    className="hover:bg-accent p-2 rounded-xl transition-colors"
                                    onClick={() => toggleSidebar()}
                                >
                                    <Menu className="h-5 w-5 text-muted-foreground" />
                                </button>
                            )}
                        </div>
                    </SidebarMenuItem>
                </SidebarMenu>
            </SidebarHeader>

            <SidebarContent>
                <SidebarMenu className="px-2">
                    {navLinks.map((link) => {
                        const isActive = pathname === link.href;
                        return (
                            <SidebarMenuItem key={link.href}>
                                <SidebarMenuButton
                                    asChild
                                    className={cn(
                                        "flex items-center px-4 py-6 rounded-xl transition-all",
                                        isActive
                                            ? "bg-primary-50 dark:bg-primary-950/50 text-primary-700 dark:text-primary-300"
                                            : "text-muted-foreground hover:bg-accent hover:text-foreground",
                                        !open && "justify-center px-3"
                                    )}
                                >
                                    <Link href={link.href} className="w-full" scroll={false}>
                                        <div className="flex items-center gap-3">
                                            <link.icon
                                                className={`h-5 w-5 flex-shrink-0 ${
                                                    isActive ? "text-primary-600 dark:text-primary-400" : "text-muted-foreground"
                                                }`}
                                            />

                                            {open && (
                                                <span
                                                    className={`text-sm font-medium ${
                                                        isActive ? "text-primary-700 dark:text-primary-300" : "text-foreground/80"
                                                    }`}
                                                >
                                                    {link.label}
                                                </span>
                                            )}
                                        </div>
                                    </Link>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                        );
                    })}
                </SidebarMenu>
            </SidebarContent>
        </Sidebar>
    );
}

export default AppSidebar;
