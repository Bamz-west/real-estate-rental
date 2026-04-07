"use client";

import { useState } from "react";
import {
  useGetTicketDetailQuery,
  useAddTicketReplyMutation,
  useRateTicketMutation,
  useCloseTicketMutation,
  useReopenTicketMutation,
} from "@/state/api";
import { TicketStatusBadge, TicketPriorityBadge } from "./TicketStatusBadge";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Send, Star, Clock, User } from "lucide-react";
import { motion } from "framer-motion";
import Link from "next/link";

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

interface TicketDetailProps {
  ticketId: number;
  backPath: string;
  isAdmin?: boolean;
}

const TicketDetail = ({ ticketId, backPath, isAdmin = false }: TicketDetailProps) => {
  const { data: ticket, isLoading } = useGetTicketDetailQuery(ticketId);
  const [addReply] = useAddTicketReplyMutation();
  const [rateTicket] = useRateTicketMutation();
  const [closeTicket] = useCloseTicketMutation();
  const [reopenTicket] = useReopenTicketMutation();

  const [replyContent, setReplyContent] = useState("");
  const [rating, setRating] = useState(0);
  const [ratingComment, setRatingComment] = useState("");
  const [showRating, setShowRating] = useState(false);

  const handleReply = async () => {
    if (!replyContent.trim()) return;
    await addReply({ id: ticketId, content: replyContent });
    setReplyContent("");
  };

  const handleRate = async () => {
    if (rating === 0) return;
    await rateTicket({ id: ticketId, rating, comment: ratingComment || undefined });
    setShowRating(false);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
        <p className="text-muted-foreground">Ticket not found.</p>
      </div>
    );
  }

  const isResolved = ticket.status === "Resolved" || ticket.status === "Closed";
  const canRate = isResolved && !ticket.satisfactionRating && !isAdmin;
  const canReopen = isResolved && !isAdmin;
  const canReply = !["Closed"].includes(ticket.status);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <Link href={backPath} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4">
          <ArrowLeft className="w-4 h-4" /> Back to tickets
        </Link>

        <div className="flex justify-between items-start">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm font-mono text-muted-foreground">{ticket.ticketNumber}</span>
              <TicketPriorityBadge priority={ticket.priority} />
              <TicketStatusBadge status={ticket.status} />
            </div>
            <h1 className="text-xl font-bold text-foreground">{ticket.subject}</h1>
          </div>

          <div className="flex gap-2">
            {canReopen && (
              <Button variant="outline" className="rounded-xl text-sm" onClick={() => reopenTicket(ticketId)}>
                Reopen
              </Button>
            )}
            {canRate && (
              <Button className="rounded-xl text-sm bg-primary-700 text-white hover:bg-primary-800" onClick={() => setShowRating(true)}>
                <Star className="w-4 h-4 mr-1" /> Rate Support
              </Button>
            )}
            {!isResolved && !isAdmin && (
              <Button variant="outline" className="rounded-xl text-sm text-muted-foreground" onClick={() => closeTicket(ticketId)}>
                Close Ticket
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Ticket info */}
      <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm mb-4">
          <div>
            <p className="text-muted-foreground text-xs">Category</p>
            <p className="font-medium">{categoryLabels[ticket.category] || ticket.category}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Created</p>
            <p className="font-medium">{new Date(ticket.createdAt).toLocaleDateString()}</p>
          </div>
          {ticket.assignedAdmin && (
            <div>
              <p className="text-muted-foreground text-xs">Assigned To</p>
              <p className="font-medium">{ticket.assignedAdmin.name}</p>
            </div>
          )}
          {ticket.property && (
            <div>
              <p className="text-muted-foreground text-xs">Property</p>
              <p className="font-medium">{ticket.property.name}</p>
            </div>
          )}
        </div>
        <p className="text-sm text-foreground/80 leading-relaxed">{ticket.description}</p>
      </div>

      {/* Satisfaction rating */}
      {ticket.satisfactionRating && (
        <div className="bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800 p-4">
          <div className="flex items-center gap-2">
            <div className="flex">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star key={s} className={`w-4 h-4 ${s <= ticket.satisfactionRating ? "text-amber-500 fill-amber-500" : "text-muted-foreground"}`} />
              ))}
            </div>
            <span className="text-sm text-emerald-700 dark:text-emerald-300 font-medium">You rated this support</span>
          </div>
          {ticket.satisfactionComment && (
            <p className="text-sm text-emerald-600 dark:text-emerald-400 mt-1">{ticket.satisfactionComment}</p>
          )}
        </div>
      )}

      {/* Rating form */}
      {showRating && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-card rounded-2xl border border-border/50 shadow-sm p-5 space-y-3"
        >
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Rate Your Support Experience</h3>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((s) => (
              <button key={s} onClick={() => setRating(s)} className="p-1 hover:scale-110 transition-transform">
                <Star className={`w-6 h-6 ${s <= rating ? "text-amber-500 fill-amber-500" : "text-muted-foreground"}`} />
              </button>
            ))}
          </div>
          <textarea
            className="w-full border border-border/50 rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300 bg-background"
            rows={2}
            placeholder="Any comments? (optional)"
            value={ratingComment}
            onChange={(e) => setRatingComment(e.target.value)}
          />
          <div className="flex gap-2">
            <Button onClick={handleRate} disabled={rating === 0} className="bg-primary-700 text-white rounded-xl hover:bg-primary-800">
              Submit Rating
            </Button>
            <Button variant="outline" className="rounded-xl" onClick={() => setShowRating(false)}>Cancel</Button>
          </div>
        </motion.div>
      )}

      {/* Replies thread */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
          Conversation ({ticket.replies?.length || 0})
        </h3>

        {ticket.replies?.map((reply: any, i: number) => (
          <motion.div
            key={reply.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.03 }}
            className={`rounded-2xl border p-4 ${
              reply.isInternal
                ? "bg-amber-50/50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-800"
                : reply.senderType === "admin"
                ? "bg-primary-50/50 dark:bg-primary-950/20 border-primary-200 dark:border-primary-800"
                : "bg-card border-border/50"
            }`}
          >
            <div className="flex items-center gap-2 mb-2">
              <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center">
                <User className="w-3.5 h-3.5 text-muted-foreground" />
              </div>
              <div className="flex-1">
                <span className="text-sm font-medium text-foreground">{reply.senderName}</span>
                {reply.isInternal && (
                  <span className="ml-2 text-xs bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 px-1.5 py-0.5 rounded">
                    Internal Note
                  </span>
                )}
                {reply.senderType === "admin" && !reply.isInternal && (
                  <span className="ml-2 text-xs bg-primary-100 dark:bg-primary-900/50 text-primary-700 dark:text-primary-300 px-1.5 py-0.5 rounded">
                    Support
                  </span>
                )}
              </div>
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {new Date(reply.createdAt).toLocaleString()}
              </span>
            </div>
            <p className="text-sm text-foreground/80 leading-relaxed pl-9">{reply.content}</p>
          </motion.div>
        ))}

        {ticket.replies?.length === 0 && (
          <div className="text-center py-8 text-muted-foreground text-sm">
            No replies yet. Our team will respond shortly.
          </div>
        )}
      </div>

      {/* Reply form */}
      {canReply && (
        <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-4">
          <textarea
            className="w-full border border-border/50 rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300 bg-background"
            rows={3}
            placeholder="Write your reply..."
            value={replyContent}
            onChange={(e) => setReplyContent(e.target.value)}
          />
          <div className="flex justify-end mt-3">
            <Button
              onClick={handleReply}
              disabled={!replyContent.trim()}
              className="bg-primary-700 text-white rounded-xl hover:bg-primary-800"
            >
              <Send className="w-4 h-4 mr-1.5" /> Send Reply
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default TicketDetail;
