"use client";

import { NAVBAR_HEIGHT } from "@/lib/constants";
import Link from "next/link";
import { Button } from "./ui/button";
import { useGetAuthUserQuery } from "@/state/api";
import { usePathname, useRouter } from "next/navigation";
import { signOut, fetchAuthSession } from "aws-amplify/auth";
import { MessageCircle, Plus, Menu, X, LayoutDashboard, Settings, LogOut, ChevronDown, ChevronRight, Search, BarChart3, MapPin, Users, Bell } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { SidebarTrigger } from "./ui/sidebar";
import HavynLogo from "./HavynLogo";
import { ThemeToggle } from "./ThemeToggle";
import NotificationBell from "./NotificationBell";

const isDevBypass = process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === "true";

const Navbar = () => {
    const { data: authUser } = useGetAuthUserQuery();
    const router = useRouter();
    const pathname = usePathname();

    const isDashboardPage = pathname.includes('/manager') || pathname.includes('/tenant') || pathname.includes('/admin') || pathname.includes('/messages');

    const [scrolled, setScrolled] = useState(false);
    const [hidden, setHidden] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    // The mobile menu is portaled to document.body, which only exists on the
    // client — gate it on mount so SSR doesn't touch `document`.
    const [mounted, setMounted] = useState(false);
    const lastScrollY = useRef(0);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        const handleScroll = () => {
            const y = window.scrollY;
            setScrolled(y > 20);
            // Hide when scrolling down past the bar, reveal when scrolling up.
            // Small delta avoids jitter; never hide near the very top.
            if (y > lastScrollY.current && y > NAVBAR_HEIGHT) {
                setHidden(true);
            } else if (y < lastScrollY.current - 4) {
                setHidden(false);
            }
            lastScrollY.current = y;
        };
        window.addEventListener("scroll", handleScroll, { passive: true });
        handleScroll();
        return () => window.removeEventListener("scroll", handleScroll);
    }, []);

    // Never keep the bar hidden while the mobile menu is open, and lock page
    // scroll behind the sheet.
    useEffect(() => {
        if (mobileMenuOpen) {
            setHidden(false);
            document.body.style.overflow = "hidden";
        } else {
            document.body.style.overflow = "";
        }
        return () => {
            document.body.style.overflow = "";
        };
    }, [mobileMenuOpen]);

    const handleSignOut = async () => {
        // Decide destination *before* doing async work so the finally block
        // always has something to redirect to, even if signOut throws.
        const onAdminContext =
            typeof window !== "undefined" &&
            (window.location.hostname.startsWith("admin.") ||
                window.location.hostname.startsWith("admin-") ||
                window.location.pathname.startsWith("/admin"));
        const dest = onAdminContext ? "/admin-login" : "/";

        try {
            if (isDevBypass) {
                localStorage.removeItem("dev_user");
            } else {
                // Best-effort: end the hardened admin session so the next
                // login isn't blocked by 1-concurrent-session enforcement.
                if (onAdminContext) {
                    try {
                        const session = await fetchAuthSession();
                        const idToken = session.tokens?.idToken?.toString();
                        const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "");
                        if (idToken && apiBase) {
                            await fetch(`${apiBase}/admin/session/end`, {
                                method: "POST",
                                headers: { Authorization: `Bearer ${idToken}` },
                            });
                        }
                    } catch {
                        // ignore — Cognito signout still has to happen
                    }
                }
                await signOut();
            }
        } catch {
            // signOut throws when no session exists. Swallow and still navigate.
        } finally {
            window.location.href = dest;
        }
    };

    const isLandingPage = pathname === "/";
    const isTransparent = isLandingPage && !scrolled;

    const role = authUser?.userRole?.toLowerCase();
    const dashboardHref =
        role === "manager" ? "/managers/properties"
        : role === "admin" ? "/admin/dashboard"
        : "/tenants/favorites";

    return (
        <div
            className={`fixed top-0 left-0 w-full z-50 transition-[transform,background-color,box-shadow,border-color] duration-300 ease-out will-change-transform ${
                hidden && isLandingPage ? "-translate-y-full" : "translate-y-0"
            } ${
                isTransparent
                    ? "bg-transparent"
                    : "bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-b border-gray-200 dark:border-gray-800 shadow-sm"
            }`}
            style={{ height: `${NAVBAR_HEIGHT}px` }}
        >
            <div className="relative flex justify-between items-center w-full h-full py-3 px-6 lg:px-10">
                <div className="flex items-center gap-4 md:gap-6">
                    {isDashboardPage && (
                        <div className="md:hidden">
                            <SidebarTrigger />
                        </div>
                    )}

                    <Link href={"/"} className="cursor-pointer" scroll={false}>
                        <HavynLogo size={26} white={isTransparent} wordmarkClassName="transition-colors duration-300" />
                    </Link>

                    {isDashboardPage && authUser && authUser.userRole?.toLowerCase() === 'manager' && (
                        <Button
                            className="md:ml-4 bg-primary text-white hover:bg-primary/90 rounded-xl text-sm h-9 px-4"
                            onClick={() => router.push('/managers/newproperty')}
                        >
                            <Plus className="w-4 h-4 mr-1.5" />
                            <span className="hidden md:block">Add Property</span>
                        </Button>
                    )}
                </div>

                {/* Center links: pill container with a grey/glass bg so the
                    nav reads as its own element over the hero photo. */}
                {!isDashboardPage && (
                    <div
                        className={`hidden lg:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full p-1.5 transition-colors duration-300 ${
                            isTransparent ? "bg-white/10 backdrop-blur-md" : "bg-muted"
                        }`}
                    >
                        {[
                            ...(authUser?.userRole?.toLowerCase() !== "manager"
                                ? [{ href: "/search", label: "Search", exact: false }]
                                : []),
                            { href: "/market-data", label: "Market Data", exact: true },
                            { href: "/neighborhoods", label: "Neighborhoods", exact: false },
                            { href: "/agents", label: "Agents", exact: true },
                        ].map((item) => {
                            const active = item.exact
                                ? pathname === item.href
                                : pathname.startsWith(item.href);
                            return (
                                <Link
                                    key={item.href}
                                    href={item.href}
                                    className={`whitespace-nowrap rounded-full py-2 px-[18px] text-sm font-medium transition-all ${
                                        active
                                            ? isTransparent
                                                ? "text-white bg-white/15"
                                                : "text-foreground bg-background shadow-sm"
                                            : isTransparent
                                                ? "text-white/70 hover:text-white"
                                                : "text-foreground/60 hover:text-foreground"
                                    }`}
                                >
                                    {item.label}
                                </Link>
                            );
                        })}
                    </div>
                )}

                <div className="flex items-center gap-1 sm:gap-2">
                    {/* Theme toggle: desktop only — on mobile it lives in the menu */}
                    <ThemeToggle
                        className={`hidden lg:inline-flex rounded-xl w-9 h-9 ${
                            isTransparent
                                ? "text-white/80 hover:bg-white/10 hover:text-white"
                                : "text-muted-foreground hover:bg-accent"
                        }`}
                    />

                    {authUser ? (
                        <div className="hidden lg:flex items-center gap-1 sm:gap-2">
                            <button
                                className={`relative flex items-center justify-center w-9 h-9 rounded-xl transition-colors ${isTransparent ? "hover:bg-white/10" : "hover:bg-accent"}`}
                                onClick={() => router.push("/messages")}
                            >
                                <MessageCircle className={`w-5 h-5 transition-colors duration-300 ${isTransparent ? "text-white/80" : "text-muted-foreground"}`} />
                            </button>

                            <NotificationBell isTransparent={isTransparent} />

                            <div className={`w-px h-6 hidden md:block mx-1 ${isTransparent ? "bg-white/20" : "bg-border"}`} />

                            <DropdownMenu modal={false}>
                                <DropdownMenuTrigger
                                    className={`group flex items-center gap-2.5 focus:outline-none rounded-xl px-2 py-1.5 transition-colors ${isTransparent ? "hover:bg-white/10" : "hover:bg-accent"}`}
                                >
                                    <Avatar className="h-8 w-8 ring-2 ring-transparent group-data-[state=open]:ring-primary-300 transition-all">
                                        <AvatarImage src={authUser.userInfo?.profileImageUrl || ""} />
                                        <AvatarFallback className={`text-sm font-semibold ${isTransparent ? "bg-white/20 text-white" : "bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300"}`}>
                                            {authUser.userRole?.[0].toUpperCase()}
                                        </AvatarFallback>
                                    </Avatar>
                                    <p className={`text-sm font-medium hidden md:block ${isTransparent ? "text-white" : "text-foreground"}`}>{authUser.userInfo?.name}</p>
                                    <ChevronDown className={`w-4 h-4 hidden md:block transition-transform duration-200 group-data-[state=open]:rotate-180 ${isTransparent ? "text-white/70" : "text-muted-foreground"}`} />
                                </DropdownMenuTrigger>

                                <DropdownMenuContent
                                    align="end"
                                    sideOffset={10}
                                    className="bg-popover rounded-2xl border shadow-xl p-1.5 min-w-[230px] duration-200"
                                >
                                    {/* Account header */}
                                    <div className="flex items-center gap-3 px-2.5 py-2.5 mb-1">
                                        <Avatar className="h-10 w-10">
                                            <AvatarImage src={authUser.userInfo?.profileImageUrl || ""} />
                                            <AvatarFallback className="text-sm font-semibold bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300">
                                                {authUser.userRole?.[0].toUpperCase()}
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="min-w-0">
                                            <p className="text-sm font-semibold text-foreground truncate">{authUser.userInfo?.name}</p>
                                            <p className="text-xs text-muted-foreground truncate capitalize">{authUser.userRole?.toLowerCase()}</p>
                                        </div>
                                    </div>

                                    <DropdownMenuSeparator className="my-1" />

                                    <DropdownMenuItem
                                        className="cursor-pointer rounded-lg text-sm font-medium gap-2.5 transition-colors hover:!bg-primary-50 hover:!text-primary-700 dark:hover:!bg-primary-950 dark:hover:!text-primary-300 px-3 py-2"
                                        onClick={() => {
                                            router.push(
                                                authUser.userRole?.toLowerCase() === 'manager'
                                                ? '/managers/properties'
                                                : authUser.userRole?.toLowerCase() === 'admin'
                                                ? '/admin/dashboard'
                                                : '/tenants/favorites',
                                                { scroll: false }
                                            );
                                        }}
                                    >
                                        <LayoutDashboard className="w-4 h-4" /> Dashboard
                                    </DropdownMenuItem>

                                    {authUser.userRole?.toLowerCase() !== "admin" && (
                                        <DropdownMenuItem
                                            className="cursor-pointer rounded-lg text-sm gap-2.5 transition-colors hover:!bg-accent px-3 py-2"
                                            onClick={() => {
                                                router.push(
                                                    `/${authUser.userRole?.toLowerCase()}s/settings`,
                                                    { scroll: false }
                                                );
                                            }}
                                        >
                                            <Settings className="w-4 h-4" /> Settings
                                        </DropdownMenuItem>
                                    )}

                                    <DropdownMenuSeparator className="my-1" />

                                    <DropdownMenuItem
                                        className="cursor-pointer rounded-lg text-sm gap-2.5 transition-colors text-red-600 dark:text-red-400 hover:!bg-red-50 dark:hover:!bg-red-950 px-3 py-2"
                                        onClick={handleSignOut}
                                    >
                                        <LogOut className="w-4 h-4" /> Sign out
                                    </DropdownMenuItem>
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    ): (
                        <div className="flex items-center gap-1 md:gap-2">
                            {/* Sign In: plain text, no bg */}
                            <Link
                                href={"/signin"}
                                className={`px-3 md:px-4 py-2.5 text-sm font-semibold transition-colors ${
                                    isTransparent
                                        ? "text-white/85 hover:text-white"
                                        : "text-foreground/80 hover:text-foreground"
                                }`}
                            >
                                Sign In
                            </Link>

                            {/* Sign Up is desktop-only; on mobile it lives in the menu */}
                            <Link
                                href={"/signup"}
                                className={`hidden lg:inline-flex rounded-full py-2.5 px-6 text-sm font-bold transition-colors ${
                                    isTransparent
                                        ? "bg-white/10 backdrop-blur-md text-white hover:bg-white/20"
                                        : "bg-primary text-white hover:bg-primary/90"
                                }`}
                            >
                                Sign Up
                            </Link>
                        </div>
                    )}

                    {/* Mobile menu button — the only nav control on mobile */}
                    {!isDashboardPage && (
                        <button
                            className={`lg:hidden flex items-center justify-center w-9 h-9 rounded-full transition-colors ${
                                isTransparent
                                    ? "bg-white/10 backdrop-blur-md text-white hover:bg-white/20"
                                    : "bg-muted text-foreground hover:bg-accent"
                            }`}
                            onClick={() => setMobileMenuOpen(true)}
                            aria-label="Open menu"
                        >
                            <Menu className="w-5 h-5" />
                        </button>
                    )}
                </div>
            </div>

            {/* Mobile navigation: full-screen menu.
                Portaled to <body> — the navbar has transform/backdrop-blur,
                which makes it the containing block for fixed descendants and
                would clip the "full-screen" menu to the 52px bar. */}
            {!isDashboardPage && mounted && createPortal(
                <div
                    className={`lg:hidden fixed inset-0 z-[100] bg-background flex flex-col transition-[opacity,transform] duration-300 ease-out ${
                        mobileMenuOpen
                            ? "opacity-100 translate-x-0"
                            : "opacity-0 translate-x-full pointer-events-none"
                    }`}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Menu"
                >
                    {/* Header: logo + close, aligned to the navbar height */}
                    <div
                        className="flex items-center justify-between px-5 shrink-0"
                        style={{ height: `${NAVBAR_HEIGHT}px` }}
                    >
                        <HavynLogo size={26} wordmarkClassName="text-foreground" />
                        <button
                            onClick={() => setMobileMenuOpen(false)}
                            aria-label="Close menu"
                            className="flex items-center justify-center w-10 h-10 rounded-full bg-muted hover:bg-accent transition-colors"
                        >
                            <X className="w-5 h-5 text-foreground" />
                        </button>
                    </div>

                    {/* Links: grey rounded rows with icons */}
                    <nav className="flex-1 overflow-y-auto px-5 pt-4 pb-6">
                        <div className="flex flex-col gap-2.5">
                            {[
                                ...(role !== "manager"
                                    ? [{ href: "/search", label: "Search homes", icon: Search }]
                                    : []),
                                { href: "/market-data", label: "Market data", icon: BarChart3 },
                                { href: "/neighborhoods", label: "Neighborhoods", icon: MapPin },
                                { href: "/agents", label: "Agents", icon: Users },
                            ].map((item) => {
                                const active =
                                    item.href === "/market-data" || item.href === "/agents"
                                        ? pathname === item.href
                                        : pathname.startsWith(item.href);
                                return (
                                    <Link
                                        key={item.label}
                                        href={item.href}
                                        className={`flex items-center justify-between rounded-2xl px-4 py-4 transition-colors ${
                                            active
                                                ? "bg-primary text-white"
                                                : "bg-muted text-foreground hover:bg-accent"
                                        }`}
                                        onClick={() => setMobileMenuOpen(false)}
                                        scroll={false}
                                    >
                                        <span className="flex items-center gap-3.5">
                                            <item.icon className={`w-5 h-5 ${active ? "text-white" : "text-primary"}`} />
                                            <span className="text-[17px] font-semibold">{item.label}</span>
                                        </span>
                                        <ChevronRight className={`w-5 h-5 ${active ? "text-white/70" : "text-muted-foreground"}`} />
                                    </Link>
                                );
                            })}
                        </div>

                        {authUser && (
                            <>
                                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground px-1 mt-7 mb-2.5">
                                    Account
                                </p>
                                <div className="flex flex-col gap-2.5">
                                    {[
                                        { href: dashboardHref, label: "Dashboard", icon: LayoutDashboard },
                                        ...(role !== "admin"
                                            ? [{ href: `/${role}s/settings`, label: "Settings", icon: Settings }]
                                            : []),
                                        { href: "/messages", label: "Messages", icon: MessageCircle },
                                        { href: "/notifications", label: "Notifications", icon: Bell },
                                    ].map((item) => (
                                        <Link
                                            key={item.label}
                                            href={item.href}
                                            className="flex items-center justify-between rounded-2xl px-4 py-4 bg-muted text-foreground hover:bg-accent transition-colors"
                                            onClick={() => setMobileMenuOpen(false)}
                                            scroll={false}
                                        >
                                            <span className="flex items-center gap-3.5">
                                                <item.icon className="w-5 h-5 text-primary" />
                                                <span className="text-[17px] font-semibold">{item.label}</span>
                                            </span>
                                            <ChevronRight className="w-5 h-5 text-muted-foreground" />
                                        </Link>
                                    ))}
                                </div>
                            </>
                        )}
                    </nav>

                    {/* Footer: appearance + auth/account actions */}
                    <div className="border-t border-border px-5 py-5 flex flex-col gap-4 shrink-0">
                        <div className="flex items-center justify-between rounded-2xl bg-muted px-4 py-2.5">
                            <span className="text-sm font-semibold text-foreground">Appearance</span>
                            <ThemeToggle className="rounded-xl w-9 h-9 text-muted-foreground hover:bg-accent" />
                        </div>

                        {authUser ? (
                            <Button
                                variant="outline"
                                onClick={handleSignOut}
                                className="w-full h-12 rounded-2xl text-[15px] font-semibold gap-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950"
                            >
                                <LogOut className="w-4 h-4" /> Sign out
                            </Button>
                        ) : (
                            <div className="flex flex-col gap-2.5">
                                <Link href="/signup" onClick={() => setMobileMenuOpen(false)}>
                                    <Button className="w-full h-12 rounded-2xl bg-primary text-white hover:bg-primary/90 text-[15px] font-semibold">
                                        Create account
                                    </Button>
                                </Link>
                                <Link href="/signin" onClick={() => setMobileMenuOpen(false)}>
                                    <Button variant="outline" className="w-full h-12 rounded-2xl text-[15px] font-semibold">
                                        Sign in
                                    </Button>
                                </Link>
                            </div>
                        )}
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
}

export default Navbar;
