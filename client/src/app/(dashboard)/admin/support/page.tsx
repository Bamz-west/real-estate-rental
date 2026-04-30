"use client";

import RequireAdminTier from "@/components/RequireAdminTier";

import { useState } from "react";
import {
  useGetAllTicketsQuery,
  useGetSupportAnalyticsQuery,
  useUpdateTicketStatusMutation,
  useAssignTicketMutation,
  useEscalateTicketMutation,
} from "@/state/api";
import Header from "@/components/Header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomSelect } from "@/components/ui/custom-select";
import { TicketStatusBadge, TicketPriorityBadge } from "@/components/support/TicketStatusBadge";
import { motion } from "framer-motion";
import {
  Headset,
  Clock,
  AlertTriangle,
  CheckCircle,
  BarChart3,
  Search,
  ChevronRight,
  Star,
} from "lucide-react";
import Link from "next/link";

const statusFilters = [
  { value: "", label: "All Status" },
  { value: "Open", label: "Open" },
  { value: "AwaitingAgent", label: "Awaiting Agent" },
  { value: "AwaitingUser", label: "Awaiting User" },
  { value: "InProgress", label: "In Progress" },
  { value: "Escalated", label: "Escalated" },
  { value: "Resolved", label: "Resolved" },
  { value: "Closed", label: "Closed" },
];

const categoryLabels: Record<string, string> = {
  PaymentNotReflected: "Payment Not Reflected",
  CautionFeeDispute: "Caution Fee Dispute",
  RentDispute: "Rent Dispute",
  AgentVerificationIssue: "Verification Issue",
  PropertyIssue: "Property Issue",
  LeaseDispute: "Lease Dispute",
  RefundDelay: "Refund Delay",
  AccountAccess: "Account Access",
  ListingProblem: "Listing Problem",
  BookingIssue: "Booking Issue",
  GeneralInquiry: "General Inquiry",
  Other: "Other",
};

const AdminSupportPage = () => {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchInput, setSearchInput] = useState("");

  const { data: analytics } = useGetSupportAnalyticsQuery();
  const { data, isLoading } = useGetAllTicketsQuery({
    page,
    status: statusFilter || undefined,
    search: searchQuery || undefined,
  });
  const [updateStatus] = useUpdateTicketStatusMutation();
  const [escalateTicket] = useEscalateTicketMutation();

  const tickets = data?.tickets || [];
  const totalPages = data?.pages || 1;

  const handleSearch = () => {
    setSearchQuery(searchInput);
    setPage(1);
  };

  const statCards = [
    { label: "Open Tickets", value: analytics?.openTickets || 0, icon: Headset, color: "text-blue-600" },
    { label: "Escalated", value: analytics?.escalatedTickets || 0, icon: AlertTriangle, color: "text-rose-600" },
    { label: "SLA Breaches", value: analytics?.slaBreaches || 0, icon: Clock, color: "text-amber-600" },
    { label: "Resolved", value: analytics?.resolvedTickets || 0, icon: CheckCircle, color: "text-emerald-600" },
    { label: "Avg Satisfaction", value: analytics?.avgSatisfaction ? `${Number(analytics.avgSatisfaction).toFixed(1)}/5` : "N/A", icon: Star, color: "text-amber-500" },
  ];

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex justify-between items-start">
        <Header title="Support Tickets" subTitle="Manage and resolve user support requests" />
        <Link href="/admin/support/analytics">
          <Button variant="outline" className="rounded-xl">
            <BarChart3 className="w-4 h-4 mr-1.5" /> Analytics
          </Button>
        </Link>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {statCards.map((stat, i) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="bg-card rounded-2xl border border-border/50 shadow-sm p-4"
          >
            <div className="flex items-center gap-2 mb-2">
              <stat.icon className={`w-4 h-4 ${stat.color}`} />
              <span className="text-xs text-muted-foreground">{stat.label}</span>
            </div>
            <p className="text-2xl font-bold text-foreground">{stat.value}</p>
          </motion.div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex gap-3 flex-wrap items-center">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search tickets..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            className="pl-9 rounded-xl border-border/50"
          />
        </div>
        <CustomSelect
          value={statusFilter}
          onValueChange={(v) => { setStatusFilter(v); setPage(1); }}
          options={statusFilters}
          triggerClassName="rounded-xl border-border/50 w-[180px]"
        />
      </div>

      {/* Ticket List */}
      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : tickets.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <Headset className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No tickets found</p>
        </div>
      ) : (
        <div className="space-y-2">
          {tickets.map((ticket: any, i: number) => (
            <motion.div
              key={ticket.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.03 }}
            >
              <Link href={`/admin/support/${ticket.id}`}>
                <div className="bg-card rounded-xl border border-border/50 shadow-sm p-4 hover:border-primary-200 dark:hover:border-primary-800 transition-colors cursor-pointer">
                  <div className="flex items-center justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-mono text-muted-foreground">{ticket.ticketNumber}</span>
                        <TicketPriorityBadge priority={ticket.priority} />
                        <TicketStatusBadge status={ticket.status} />
                      </div>
                      <h3 className="font-medium text-foreground text-sm truncate">{ticket.subject}</h3>
                      <div className="flex gap-3 mt-1 text-xs text-muted-foreground">
                        <span className="px-1.5 py-0.5 bg-muted rounded">
                          {categoryLabels[ticket.category] || ticket.category}
                        </span>
                        <span>{ticket.creatorType}</span>
                        {ticket.assignedAdmin && <span>Assigned: {ticket.assignedAdmin.name}</span>}
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(ticket.createdAt).toLocaleDateString()}
                        </span>
                        {ticket._count?.replies > 0 && <span>{ticket._count.replies} replies</span>}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-muted-foreground flex-shrink-0 ml-3" />
                  </div>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex justify-center gap-2">
          <Button variant="outline" className="rounded-xl text-sm" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>Previous</Button>
          <span className="flex items-center text-sm text-muted-foreground px-3">Page {page} of {totalPages}</span>
          <Button variant="outline" className="rounded-xl text-sm" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>Next</Button>
        </div>
      )}
    </div>
  );
};

const AdminSupportPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "Admin", "SupportAdmin", "SupportAgent"]}>
    <AdminSupportPage />
  </RequireAdminTier>
);

export default AdminSupportPageGuarded;
