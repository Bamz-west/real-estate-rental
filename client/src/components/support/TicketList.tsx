"use client";

import { TicketStatusBadge, TicketPriorityBadge } from "./TicketStatusBadge";
import { Clock, MessageSquare, ChevronRight } from "lucide-react";
import { motion } from "framer-motion";
import Link from "next/link";

interface TicketListProps {
  tickets: any[];
  basePath: string; // e.g. "/tenants/support"
}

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

const TicketList = ({ tickets, basePath }: TicketListProps) => {
  return (
    <div className="space-y-3">
      {tickets.map((ticket: any, i: number) => (
        <motion.div
          key={ticket.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.04 }}
        >
          <Link href={`${basePath}/${ticket.id}`}>
            <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5 hover:border-primary-200 dark:hover:border-primary-800 transition-colors cursor-pointer">
              <div className="flex justify-between items-start mb-2">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs font-mono text-muted-foreground">{ticket.ticketNumber}</span>
                    <TicketPriorityBadge priority={ticket.priority} />
                  </div>
                  <h3 className="font-semibold text-foreground truncate">{ticket.subject}</h3>
                  {ticket.property && (
                    <p className="text-sm text-muted-foreground mt-0.5">{ticket.property.name}</p>
                  )}
                </div>
                <div className="flex items-center gap-2 ml-4 flex-shrink-0">
                  <TicketStatusBadge status={ticket.status} />
                  <ChevronRight className="w-4 h-4 text-muted-foreground" />
                </div>
              </div>

              <div className="flex gap-4 text-xs text-muted-foreground mt-3">
                <span className="px-2 py-0.5 bg-muted rounded-md">
                  {categoryLabels[ticket.category] || ticket.category}
                </span>
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(ticket.createdAt).toLocaleDateString()}
                </span>
                {ticket._count?.replies > 0 && (
                  <span className="flex items-center gap-1">
                    <MessageSquare className="w-3 h-3" />
                    {ticket._count.replies} {ticket._count.replies === 1 ? "reply" : "replies"}
                  </span>
                )}
              </div>
            </div>
          </Link>
        </motion.div>
      ))}
    </div>
  );
};

export default TicketList;
