"use client";

import {
  useGetNotificationsQuery,
  useGetUnreadNotificationCountQuery,
  useMarkNotificationReadMutation,
  useGetAuthUserQuery,
} from "@/state/api";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Bell } from "lucide-react";
import { useRouter } from "next/navigation";

const POLL_MS = 60_000;

const getDeepLink = (
  notif: { type: string; metadata?: any },
  role: string | undefined
): string | null => {
  const role_ = role?.toLowerCase();
  const meta = notif.metadata || {};

  switch (notif.type) {
    case "ApplicationUpdate":
      if (role_ === "tenant") return "/tenants/applications";
      if (role_ === "manager" || role_ === "landlord") return "/managers/applications";
      return null;
    case "PaymentReceived":
      if (role_ === "manager" || role_ === "landlord") return "/managers/earnings";
      if (role_ === "tenant") return "/tenants/invoices";
      return null;
    case "PaymentReminder":
      return role_ === "tenant" ? "/tenants/invoices" : null;
    case "LeaseExpiring":
      return role_ === "tenant" ? "/tenants/leases" : "/managers/renewals";
    case "NewMessage":
      return meta.conversationId
        ? `/messages?conversation=${meta.conversationId}`
        : "/messages";
    case "ListingApproved":
    case "ListingRejected":
      return "/managers/properties";
    case "ReportUpdate":
      return role_ === "admin" ? "/admin/reports" : null;
    default:
      return null;
  }
};

const NotificationBell = ({ isTransparent }: { isTransparent?: boolean }) => {
  const router = useRouter();
  const { data: authUser } = useGetAuthUserQuery();
  const { data: countData } = useGetUnreadNotificationCountQuery(undefined, {
    pollingInterval: POLL_MS,
    skip: !authUser,
  });
  const { data: listData } = useGetNotificationsQuery(
    { page: 1 },
    { skip: !authUser, pollingInterval: POLL_MS }
  );
  const [markRead] = useMarkNotificationReadMutation();

  const unread = countData?.unreadCount ?? 0;
  const notifications = (
    Array.isArray(listData) ? listData : listData?.notifications || []
  ).slice(0, 5);

  const handleClick = async (notif: any) => {
    if (!notif.isRead) {
      try {
        await markRead(notif.id).unwrap();
      } catch {
        // ignore
      }
    }
    const link = getDeepLink(notif, authUser?.userRole);
    router.push(link || "/notifications");
  };

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          className={`relative hidden md:flex items-center justify-center w-9 h-9 rounded-xl transition-colors ${
            isTransparent ? "hover:bg-white/10" : "hover:bg-accent"
          }`}
          aria-label="Notifications"
        >
          <Bell
            className={`w-5 h-5 transition-colors duration-300 ${
              isTransparent ? "text-white/80" : "text-muted-foreground"
            }`}
          />
          {unread > 0 && (
            <span className="absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold flex items-center justify-center leading-none">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        className="bg-popover rounded-xl border shadow-lg p-0 w-[340px] max-h-[420px] overflow-hidden flex flex-col"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/50">
          <p className="text-sm font-semibold text-foreground">Notifications</p>
          {unread > 0 && (
            <span className="text-xs text-muted-foreground">{unread} unread</span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <Bell className="w-6 h-6 text-muted-foreground mx-auto mb-2" />
              <p className="text-xs text-muted-foreground">No notifications yet</p>
            </div>
          ) : (
            notifications.map((notif: any) => (
              <button
                key={notif.id}
                onClick={() => handleClick(notif)}
                className={`w-full text-left px-4 py-3 border-b border-border/30 last:border-b-0 hover:bg-accent transition-colors ${
                  !notif.isRead ? "bg-primary-50/30 dark:bg-primary-950/20" : ""
                }`}
              >
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-foreground truncate">
                        {notif.title}
                      </p>
                      {!notif.isRead && (
                        <span className="w-1.5 h-1.5 rounded-full bg-primary-600 shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                      {notif.message}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {new Date(notif.createdAt).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>

        <button
          onClick={() => router.push("/notifications")}
          className="px-4 py-2.5 border-t border-border/50 text-xs font-medium text-primary-700 dark:text-primary-400 hover:bg-accent transition-colors"
        >
          View all notifications
        </button>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default NotificationBell;
