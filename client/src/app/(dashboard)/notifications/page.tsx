"use client";

import {
  useGetNotificationsQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
} from "@/state/api";
import { Button } from "@/components/ui/button";
import {
  Bell,
  CheckCheck,
  FileText,
  CreditCard,
  MessageSquare,
  AlertTriangle,
  Home,
  Shield,
  Clock,
} from "lucide-react";
import Header from "@/components/Header";
import { motion } from "framer-motion";

const typeConfig: Record<string, { icon: typeof Bell; bg: string; color: string }> = {
  ApplicationUpdate: { icon: FileText, bg: "bg-blue-50", color: "text-blue-600" },
  PaymentReminder: { icon: CreditCard, bg: "bg-amber-50", color: "text-amber-600" },
  PaymentReceived: { icon: CreditCard, bg: "bg-emerald-50", color: "text-emerald-600" },
  LeaseExpiring: { icon: Clock, bg: "bg-orange-50", color: "text-orange-600" },
  NewMessage: { icon: MessageSquare, bg: "bg-primary-50", color: "text-primary-600" },
  ListingApproved: { icon: Home, bg: "bg-emerald-50", color: "text-emerald-600" },
  ListingRejected: { icon: Home, bg: "bg-rose-50", color: "text-rose-600" },
  ReportUpdate: { icon: AlertTriangle, bg: "bg-amber-50", color: "text-amber-600" },
  SystemAlert: { icon: Shield, bg: "bg-muted", color: "text-muted-foreground" },
};

const NotificationsPage = () => {
  const { data, isLoading } = useGetNotificationsQuery({ page: 1 });
  const [markRead] = useMarkNotificationReadMutation();
  const [markAllRead] = useMarkAllNotificationsReadMutation();

  const notifications = Array.isArray(data) ? data : data?.notifications || [];

  const unreadCount = notifications.filter((n: any) => !n.isRead).length;

  const handleMarkRead = async (id: number) => {
    await markRead(id);
  };

  if (isLoading)
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-3xl mx-auto space-y-6">
      <div className="flex justify-between items-start">
        <Header title="Notifications" subTitle={`${unreadCount} unread notification${unreadCount !== 1 ? "s" : ""}`} />
        {unreadCount > 0 && (
          <Button
            variant="outline"
            size="sm"
            className="rounded-xl text-sm"
            onClick={() => markAllRead()}
          >
            <CheckCheck className="w-4 h-4 mr-1.5" /> Mark all read
          </Button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <Bell className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No notifications yet</p>
          <p className="text-muted-foreground text-xs mt-1">You&apos;ll be notified about important updates</p>
        </div>
      ) : (
        <div className="space-y-2">
          {notifications.map((notif: any, i: number) => {
            const config = typeConfig[notif.type] || typeConfig.SystemAlert;
            const Icon = config.icon;

            return (
              <motion.div
                key={notif.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
                className={`rounded-2xl border shadow-sm p-4 flex items-start gap-3 cursor-pointer transition-colors ${
                  notif.isRead
                    ? "bg-card border-border/50"
                    : "bg-primary-50/30 border-primary-100"
                }`}
                onClick={() => !notif.isRead && handleMarkRead(notif.id)}
              >
                <div className={`w-10 h-10 rounded-xl ${config.bg} flex items-center justify-center shrink-0`}>
                  <Icon className={`w-5 h-5 ${config.color}`} />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className={`text-sm font-medium ${notif.isRead ? "text-foreground" : "text-foreground"}`}>
                      {notif.title}
                    </p>
                    {!notif.isRead && (
                      <span className="w-2 h-2 rounded-full bg-primary-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground mt-0.5 line-clamp-2">{notif.message}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {new Date(notif.createdAt).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default NotificationsPage;
