"use client";

import Navbar from "@/components/Navbar";
import { SidebarProvider } from "@/components/ui/sidebar";
import Sidebar from "@/components/AppSidebar"
import { NAVBAR_HEIGHT } from "@/lib/constants";
import { api, useGetAuthUserQuery } from "@/state/api";
import { useAppDispatch } from "@/state/redux";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { connectSocket, disconnectSocket, getSocket } from "@/lib/socket";
import { toast } from "sonner";

const DashboardLayout = ({ children }: { children: React.ReactNode }) => {
    const { data: authUser, isLoading: authLoading } = useGetAuthUserQuery();
    const dispatch = useAppDispatch();
    const router = useRouter();
    const pathname = usePathname();
    const hasRedirected = useRef(false);

    // Connect socket and listen for real-time events
    useEffect(() => {
        if (!authUser?.cognitoInfo?.userId) return;

        const socket = connectSocket(authUser.cognitoInfo.userId);

        // Any server push to this user means their notification feed changed —
        // invalidate so BOTH the bell badge and the dropdown list refetch
        // immediately (not just on the 60s poll).
        socket.onAny(() => {
            dispatch(api.util.invalidateTags(["Notifications"]));
        });

        socket.on("verification_update", (data: { status: string; note?: string }) => {
            if (data.status === "approved") {
                toast.success("Your account has been verified!", {
                    description: "You now have full access to the platform.",
                    duration: 6000,
                });
            } else if (data.status === "rejected") {
                toast.error("Verification request declined", {
                    description: data.note || "Please re-upload a valid document.",
                    duration: 8000,
                });
            }
        });

        socket.on("new_application", (data: { propertyTitle?: string; applicantName?: string }) => {
            toast.info("New application received", {
                description: data.propertyTitle
                    ? `${data.applicantName || "Someone"} applied for ${data.propertyTitle}`
                    : "You have a new rental application to review.",
                duration: 5000,
            });
        });

        socket.on("support_ticket_created", (data: { ticketNumber?: string; subject?: string }) => {
            toast.info("New support ticket", {
                description: data.ticketNumber ? `${data.ticketNumber}: ${data.subject}` : "A new support ticket needs attention.",
                duration: 5000,
            });
        });

        socket.on("support_ticket_reply", (data: { ticketNumber?: string }) => {
            toast.info("New reply on support ticket", {
                description: data.ticketNumber ? `Ticket ${data.ticketNumber} has a new reply.` : "You have a new reply on a support ticket.",
                duration: 5000,
            });
        });

        socket.on("support_ticket_resolved", (data: { ticketNumber?: string }) => {
            toast.success("Support ticket resolved", {
                description: data.ticketNumber ? `Ticket ${data.ticketNumber} has been resolved.` : "Your support ticket has been resolved.",
                duration: 5000,
            });
        });

        socket.on("support_ticket_escalated", (data: { ticketNumber?: string; subject?: string }) => {
            toast.warning("Ticket escalated", {
                description: data.ticketNumber ? `${data.ticketNumber}: ${data.subject} requires immediate attention.` : "A ticket has been escalated.",
                duration: 8000,
            });
        });

        socket.on("sla_warning", (data: { ticketNumber?: string }) => {
            toast.error("SLA Breach Warning", {
                description: data.ticketNumber ? `Ticket ${data.ticketNumber} has exceeded its SLA deadline.` : "A ticket has breached its SLA.",
                duration: 10000,
            });
        });

        socket.on("application_status", (data: { status: string; propertyTitle?: string }) => {
            const status = data.status?.toLowerCase();
            if (status === "approved") {
                toast.success("Application approved!", {
                    description: data.propertyTitle ? `Your application for ${data.propertyTitle} was approved.` : "Your rental application was approved.",
                    duration: 6000,
                });
            } else if (status === "denied" || status === "rejected") {
                toast.error("Application not approved", {
                    description: data.propertyTitle ? `Your application for ${data.propertyTitle} was not approved.` : "Your rental application was not approved.",
                    duration: 6000,
                });
            }
        });

        return () => {
            const s = getSocket();
            if (s) {
                s.offAny();
                s.off("verification_update");
                s.off("new_application");
                s.off("application_status");
                s.off("support_ticket_created");
                s.off("support_ticket_reply");
                s.off("support_ticket_resolved");
                s.off("support_ticket_escalated");
                s.off("sla_warning");
            }
            disconnectSocket();
        };
    }, [authUser?.cognitoInfo?.userId]);

    useEffect(() => {
        if (!authUser || hasRedirected.current) return;
        const userRole = authUser.userRole?.toLowerCase();

        const rolePathMap: Record<string, string> = {
            admin: "/admin",
            manager: "/managers",
            landlord: "/landlords",
            tenant: "/tenants",
        };
        const ownPrefix = rolePathMap[userRole || ""] || "/tenants";
        const otherPrefixes = Object.values(rolePathMap).filter((p) => p !== ownPrefix);
        const needsRedirect =
            (userRole === "admin" && !pathname.startsWith("/admin")) ||
            otherPrefixes.some((p) => pathname.startsWith(p));

        if (needsRedirect) {
            hasRedirected.current = true;
            // PropertyOps admins have no access to the platform dashboard — their
            // home is the Ops Console.
            const adminTier = (authUser?.userInfo as { role?: string } | undefined)?.role;
            const adminHome = adminTier === "PropertyOps" ? "/admin/ops" : "/admin/dashboard";
            const defaultPath =
                userRole === "admin" ? adminHome :
                userRole === "manager" ? "/managers/properties" :
                userRole === "landlord" ? "/landlords/properties" :
                "/tenants/favorites";
            router.replace(defaultPath, { scroll: false });
        }
    }, [authUser, pathname, router]);

    if (authLoading) return (
        <div className="min-h-screen w-full bg-background flex items-center justify-center">
            <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-[3px] border-primary-200 border-t-primary-700 rounded-full animate-spin" />
                <p className="text-sm text-muted-foreground font-medium animate-pulse">Loading your dashboard...</p>
            </div>
        </div>
    )

    if (!authUser?.userRole) return null;

    return (
        <SidebarProvider>
            <div className="min-h-screen w-full bg-background">
                <Navbar />

                <div style={{ paddingTop: `${NAVBAR_HEIGHT}px` }}>
                    <main className="flex min-h-[calc(100vh-var(--navbar-h))]"
                        style={{ "--navbar-h": `${NAVBAR_HEIGHT}px` } as React.CSSProperties}
                    >
                        <Sidebar
                            userType={authUser?.userRole.toLowerCase()}
                            adminTier={(authUser?.userInfo as { role?: string } | undefined)?.role as any}
                        />

                        <div className="flex-1 min-w-0">
                            {children}
                        </div>
                    </main>
                </div>
            </div>
        </SidebarProvider>
    );
}

export default DashboardLayout;
