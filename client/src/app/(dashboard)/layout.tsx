"use client";

import Navbar from "@/components/Navbar";
import { SidebarProvider } from "@/components/ui/sidebar";
import Sidebar from "@/components/AppSidebar"
import { NAVBAR_HEIGHT } from "@/lib/constants";
import { useGetAuthUserQuery } from "@/state/api";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const DashboardLayout = ({ children }: { children: React.ReactNode }) => {
    const { data: authUser, isLoading: authLoading } = useGetAuthUserQuery();
    const router = useRouter();
    const pathname = usePathname();

    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        if (authUser) {
            const userRole = authUser.userRole?.toLowerCase();

            if (
                (userRole === "manager" && pathname.startsWith("/tenants")) ||
                (userRole === "tenant" && pathname.startsWith("/managers"))
            ) {
                router.push(
                    userRole === "manager" ? "/managers/properties" : "/tenants/favorites", { scroll: false }
                );
            } else {
                setIsLoading(false);
            }
        }
    }, [authUser, pathname, router]);

    if (authLoading || isLoading) return <>Loading...</>

    if (!authUser?.userRole) return null;

    return (
        <SidebarProvider>
            <div className="min-h-screen w-full bg-primary-100">
                <Navbar />

                <div>
                    <main className="flex">
                        <Sidebar userType={authUser?.userRole.toLowerCase()} />

                        <div className="flex-grow transition-all duration-300" style={{ marginTop: `${NAVBAR_HEIGHT}px` }}>
                            {children}
                        </div>
                    </main>
                </div>
            </div>
        </SidebarProvider>
    );
}

export default DashboardLayout;