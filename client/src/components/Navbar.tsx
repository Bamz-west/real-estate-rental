"use client";

import { NAVBAR_HEIGHT } from "@/lib/constants";
import Image from "next/image";
import Link from "next/link";
import { Button } from "./ui/button";
import { useGetAuthUserQuery } from "@/state/api";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "aws-amplify/auth";
import { Bell, MessageCircle, Plus, Menu, X } from "lucide-react";
import { useState, useEffect } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { SidebarTrigger } from "./ui/sidebar";
import { ThemeToggle } from "./ThemeToggle";

const isDevBypass = process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === "true";

const Navbar = () => {
    const { data: authUser } = useGetAuthUserQuery();
    const router = useRouter();
    const pathname = usePathname();

    const isDashboardPage = pathname.includes('/manager') || pathname.includes('/tenant') || pathname.includes('/admin') || pathname.includes('/messages');

    const [scrolled, setScrolled] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    useEffect(() => {
        const handleScroll = () => setScrolled(window.scrollY > 20);
        window.addEventListener("scroll", handleScroll, { passive: true });
        handleScroll();
        return () => window.removeEventListener("scroll", handleScroll);
    }, []);

    const handleSignOut = async () => {
        if (isDevBypass) {
            localStorage.removeItem("dev_user");
        } else {
            await signOut();
        }
        window.location.href = '/';
    };

    const isLandingPage = pathname === "/";
    const isTransparent = isLandingPage && !scrolled;

    return (
        <div
            className={`fixed top-0 left-0 w-full z-50 transition-all duration-300 ${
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
                            <svg width="28" height="28" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
                                <path d="M64 10L108 50V100C108 102.2 106.2 104 104 104H64V10Z" fill={isTransparent ? "rgba(255,255,255,0.7)" : "#1e3f65"}/>
                                <path d="M56 10L12 50V100C12 102.2 13.8 104 16 104H56V10Z" fill={isTransparent ? "white" : "#1a365d"}/>
                                <path d="M56 10L64 10L108 50L100 50L60 16L20 50L12 50L56 10Z" fill="#c9a962"/>
                                <rect x="58" y="10" width="4" height="94" fill="#c9a962" opacity="0.3"/>
                                <path d="M36 104V70C36 61.2 43.2 54 52 54V104H36Z" fill="#c9a962"/>
                                <rect x="72" y="58" width="12" height="12" rx="2" fill="#c9a962" opacity="0.5"/>
                                <rect x="72" y="76" width="12" height="12" rx="2" fill="#c9a962" opacity="0.5"/>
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

                            <button
                                className={`relative hidden md:flex items-center justify-center w-9 h-9 rounded-xl transition-colors ${isTransparent ? "hover:bg-white/10" : "hover:bg-accent"}`}
                                onClick={() => router.push("/notifications")}
                            >
                                <Bell className={`w-5 h-5 transition-colors duration-300 ${isTransparent ? "text-white/80" : "text-muted-foreground"}`} />
                            </button>

                            <div className={`w-px h-6 hidden md:block mx-1 ${isTransparent ? "bg-white/20" : "bg-border"}`} />

                            <DropdownMenu modal={false}>
                                <DropdownMenuTrigger
                                    className={`flex items-center gap-2.5 focus:outline-none rounded-xl px-2 py-1.5 transition-colors ${isTransparent ? "hover:bg-white/10" : "hover:bg-accent"}`}
                                >
                                    <Avatar className="h-8 w-8">
                                        <AvatarImage src={authUser.userInfo?.profileImageUrl || ""} />
                                        <AvatarFallback className={`text-sm font-semibold ${isTransparent ? "bg-white/20 text-white" : "bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300"}`}>
                                            {authUser.userRole?.[0].toUpperCase()}
                                        </AvatarFallback>
                                    </Avatar>
                                    <p className={`text-sm font-medium hidden md:block ${isTransparent ? "text-white" : "text-foreground"}`}>{authUser.userInfo?.name}</p>
                                </DropdownMenuTrigger>

                                <DropdownMenuContent className="bg-popover rounded-xl border shadow-lg p-1 min-w-[180px]">
                                    <DropdownMenuItem
                                        className="cursor-pointer rounded-lg text-sm font-medium hover:!bg-primary-50 hover:!text-primary-700 dark:hover:!bg-primary-950 dark:hover:!text-primary-300 px-3 py-2"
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
                                        Dashboard
                                    </DropdownMenuItem>

                                    {authUser.userRole?.toLowerCase() !== "admin" && (
                                        <DropdownMenuItem
                                            className="cursor-pointer rounded-lg text-sm hover:!bg-accent px-3 py-2"
                                            onClick={() => {
                                                router.push(
                                                    `/${authUser.userRole?.toLowerCase()}s/settings`,
                                                    { scroll: false }
                                                );
                                            }}
                                        >
                                            Settings
                                        </DropdownMenuItem>
                                    )}

                                    <DropdownMenuSeparator className="my-1" />

                                    <DropdownMenuItem
                                        className="cursor-pointer rounded-lg text-sm text-red-600 dark:text-red-400 hover:!bg-red-50 dark:hover:!bg-red-950 px-3 py-2"
                                        onClick={handleSignOut}
                                    >
                                        Sign out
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
