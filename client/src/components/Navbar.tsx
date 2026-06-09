"use client";

import { NAVBAR_HEIGHT } from "@/lib/constants";
import Image from "next/image";
import Link from "next/link";
import { Button } from "./ui/button";
import { useGetAuthUserQuery } from "@/state/api";
import { usePathname, useRouter } from "next/navigation";
import { signOut, fetchAuthSession } from "aws-amplify/auth";
import { MessageCircle, Plus, Menu, X, LayoutDashboard, Settings, LogOut, ChevronDown } from "lucide-react";
import { useState, useEffect, useRef } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { SidebarTrigger } from "./ui/sidebar";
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
    const lastScrollY = useRef(0);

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

    // Never keep the bar hidden while the mobile menu is open.
    useEffect(() => {
        if (mobileMenuOpen) setHidden(false);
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
            <div className="flex justify-between items-center w-full h-full py-3 px-6 lg:px-10">
                <div className="flex items-center gap-4 md:gap-6">
                    {isDashboardPage && (
                        <div className="md:hidden">
                            <SidebarTrigger />
                        </div>
                    )}

                    <Link href={"/"} className="cursor-pointer" scroll={false}>
                        <div className="flex items-center gap-1.5">
                            <svg width="28" height="28" viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
                                <g transform="translate(30, 30)">
                                    <rect x="22" y="12" width="76" height="76" rx="18" fill={isTransparent ? "#ffffff" : "#2563eb"}/>
                                    <rect x="2" y="46" width="44" height="44" rx="11" fill={isTransparent ? "rgba(255,255,255,0.55)" : "#1a365d"}/>
                                    <rect x="20" y="46" width="4" height="44" fill={isTransparent ? "transparent" : "#ffffff"}/>
                                    <circle cx="76" cy="34" r="5" fill={isTransparent ? "rgba(255,255,255,0.3)" : "#ffffff"}/>
                                </g>
                            </svg>
                            <span className={`text-xl font-bold tracking-tight leading-none transition-colors duration-300 ${isTransparent ? "text-white" : "text-foreground"}`} style={{fontFamily: "var(--font-dm-sans)"}}>havyn</span>
                        </div>
                    </Link>

                    {isDashboardPage && authUser && authUser.userRole?.toLowerCase() === 'manager' && (
                        <Button
                            className="md:ml-4 bg-primary-600 text-white hover:bg-primary-700 rounded-xl text-sm h-9 px-4"
                            onClick={() => router.push('/managers/newproperty')}
                        >
                            <Plus className="w-4 h-4 mr-1.5" />
                            <span className="hidden md:block">Add Property</span>
                        </Button>
                    )}
                </div>

                {!isDashboardPage && (
                    <div className="hidden lg:flex items-center gap-5">
                        {authUser?.userRole?.toLowerCase() !== "manager" && (
                            <Link
                                href="/search"
                                className={`text-sm font-medium transition-colors ${
                                    pathname.startsWith("/search")
                                        ? isTransparent ? "text-white" : "text-foreground"
                                        : isTransparent ? "text-white/70 hover:text-white" : "text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                Search
                            </Link>
                        )}
                        <Link
                            href="/market-data"
                            className={`text-sm font-medium transition-colors ${
                                pathname === "/market-data"
                                    ? isTransparent ? "text-white" : "text-foreground"
                                    : isTransparent ? "text-white/70 hover:text-white" : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            Market Data
                        </Link>
                        <Link
                            href="/neighborhoods"
                            className={`text-sm font-medium transition-colors ${
                                pathname.startsWith("/neighborhoods")
                                    ? isTransparent ? "text-white" : "text-foreground"
                                    : isTransparent ? "text-white/70 hover:text-white" : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            Neighborhoods
                        </Link>
                        <Link
                            href="/agents"
                            className={`text-sm font-medium transition-colors ${
                                pathname === "/agents"
                                    ? isTransparent ? "text-white" : "text-foreground"
                                    : isTransparent ? "text-white/70 hover:text-white" : "text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            Agents
                        </Link>
                    </div>
                )}

                <div className="flex items-center gap-1 sm:gap-2">
                    {/* Mobile menu toggle for non-dashboard pages */}
                    {!isDashboardPage && (
                        <button
                            className={`lg:hidden flex items-center justify-center w-9 h-9 rounded-xl transition-colors ${isTransparent ? "hover:bg-white/10" : "hover:bg-accent"}`}
                            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                        >
                            {mobileMenuOpen ? (
                                <X className={`w-5 h-5 ${isTransparent ? "text-white" : "text-foreground"}`} />
                            ) : (
                                <Menu className={`w-5 h-5 ${isTransparent ? "text-white" : "text-foreground"}`} />
                            )}
                        </button>
                    )}

                    <ThemeToggle
                        className={`rounded-xl w-9 h-9 ${
                            isTransparent
                                ? "text-white/80 hover:bg-white/10 hover:text-white"
                                : "text-muted-foreground hover:bg-accent"
                        }`}
                    />

                    {authUser ? (
                        <>
                            <button
                                className={`relative hidden md:flex items-center justify-center w-9 h-9 rounded-xl transition-colors ${isTransparent ? "hover:bg-white/10" : "hover:bg-accent"}`}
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
                        </>
                    ): (
                        <div className="flex items-center gap-2">
                            <Link href={"/signin"}>
                                <Button
                                    variant={"ghost"}
                                    className={`rounded-xl text-sm h-9 ${
                                        isTransparent
                                            ? "text-white hover:text-white hover:bg-white/10"
                                            : "text-foreground hover:bg-accent"
                                    }`}
                                >
                                    Sign In
                                </Button>
                            </Link>

                            <Link href={"/signup"}>
                                <Button
                                    className={`rounded-xl text-sm h-9 ${
                                        isTransparent
                                            ? "bg-white text-gray-900 hover:bg-white/90"
                                            : "bg-primary-600 text-white hover:bg-primary-700"
                                    }`}
                                >
                                    Sign Up
                                </Button>
                            </Link>
                        </div>
                    )}
                </div>
            </div>

            {/* Mobile navigation menu */}
            {!isDashboardPage && mobileMenuOpen && (
                <div className="lg:hidden absolute top-full left-0 w-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-b border-gray-200 dark:border-gray-800 shadow-lg">
                    <nav className="flex flex-col px-6 py-3 gap-1">
                        {authUser?.userRole?.toLowerCase() !== "manager" && (
                            <Link
                                href="/search"
                                className={`py-2.5 px-3 rounded-lg text-sm font-medium transition-colors ${
                                    pathname.startsWith("/search")
                                        ? "bg-primary-50 dark:bg-primary-950 text-primary-700 dark:text-primary-300"
                                        : "text-muted-foreground hover:bg-accent hover:text-foreground"
                                }`}
                                onClick={() => setMobileMenuOpen(false)}
                            >
                                Search
                            </Link>
                        )}
                        <Link
                            href="/market-data"
                            className={`py-2.5 px-3 rounded-lg text-sm font-medium transition-colors ${
                                pathname === "/market-data"
                                    ? "bg-primary-50 dark:bg-primary-950 text-primary-700 dark:text-primary-300"
                                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                            }`}
                            onClick={() => setMobileMenuOpen(false)}
                        >
                            Market Data
                        </Link>
                        <Link
                            href="/neighborhoods"
                            className={`py-2.5 px-3 rounded-lg text-sm font-medium transition-colors ${
                                pathname.startsWith("/neighborhoods")
                                    ? "bg-primary-50 dark:bg-primary-950 text-primary-700 dark:text-primary-300"
                                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                            }`}
                            onClick={() => setMobileMenuOpen(false)}
                        >
                            Neighborhoods
                        </Link>
                        <Link
                            href="/agents"
                            className={`py-2.5 px-3 rounded-lg text-sm font-medium transition-colors ${
                                pathname === "/agents"
                                    ? "bg-primary-50 dark:bg-primary-950 text-primary-700 dark:text-primary-300"
                                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                            }`}
                            onClick={() => setMobileMenuOpen(false)}
                        >
                            Agents
                        </Link>

                        {/* Mobile-only quick links */}
                        {authUser && (
                            <>
                                <div className="border-t border-border/50 my-1" />
                                <Link
                                    href="/messages"
                                    className="py-2.5 px-3 rounded-lg text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                                    onClick={() => setMobileMenuOpen(false)}
                                >
                                    Messages
                                </Link>
                                <Link
                                    href="/notifications"
                                    className="py-2.5 px-3 rounded-lg text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                                    onClick={() => setMobileMenuOpen(false)}
                                >
                                    Notifications
                                </Link>
                            </>
                        )}
                    </nav>
                </div>
            )}
        </div>
    );
}

export default Navbar;
