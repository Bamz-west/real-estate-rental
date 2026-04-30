"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import { useState } from "react";
import { useParams } from "next/navigation";
import {
  useGetTicketDetailQuery,
  useAddTicketReplyMutation,
  useUpdateTicketStatusMutation,
  useUpdateTicketPriorityMutation,
  useEscalateTicketMutation,
  useAddInternalNoteMutation,
  useGetCannedResponsesQuery,
} from "@/state/api";
import { TicketStatusBadge, TicketPriorityBadge } from "@/components/support/TicketStatusBadge";
import { CustomSelect } from "@/components/ui/custom-select";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Send, StickyNote, Clock, User, AlertTriangle, MessageSquare } from "lucide-react";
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

const statusOptions = [
  { value: "Open", label: "Open" },
  { value: "AwaitingAgent", label: "Awaiting Agent" },
  { value: "AwaitingUser", label: "Awaiting User" },
  { value: "InProgress", label: "In Progress" },
  { value: "Resolved", label: "Resolved" },
  { value: "Closed", label: "Closed" },
];

const priorityOptions = [
  { value: "Low", label: "Low" },
  { value: "Medium", label: "Medium" },
  { value: "High", label: "High" },
  { value: "Urgent", label: "Urgent" },
];

const AdminTicketDetailPage = () => {
  const params = useParams();
  const ticketId = Number(params.id);

  const { data: ticket, isLoading } = useGetTicketDetailQuery(ticketId);
  const { data: cannedResponses = [] } = useGetCannedResponsesQuery();
  const [addReply] = useAddTicketReplyMutation();
  const [updateStatus] = useUpdateTicketStatusMutation();
  const [updatePriority] = useUpdateTicketPriorityMutation();
  const [escalateTicket] = useEscalateTicketMutation();
  const [addInternalNote] = useAddInternalNoteMutation();

  const [replyContent, setReplyContent] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [showNoteForm, setShowNoteForm] = useState(false);

  const handleReply = async () => {
    if (!replyContent.trim()) return;
    await addReply({ id: ticketId, content: replyContent });
    setReplyContent("");
  };

  const handleNote = async () => {
    if (!noteContent.trim()) return;
    await addInternalNote({ id: ticketId, content: noteContent });
    setNoteContent("");
    setShowNoteForm(false);
  };

  const handleCannedResponse = (content: string) => {
    setReplyContent(content);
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
      <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto">
        <p className="text-muted-foreground">Ticket not found.</p>
      </div>
    );
  }

  const slaBreached = ticket.slaDeadline && !ticket.firstResponseAt && new Date(ticket.slaDeadline) < new Date();

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <Link href="/admin/support" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4">
          <ArrowLeft className="w-4 h-4" /> Back to tickets
        </Link>

        <div className="flex justify-between items-start">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-sm font-mono text-muted-foreground">{ticket.ticketNumber}</span>
              <TicketPriorityBadge priority={ticket.priority} />
              <TicketStatusBadge status={ticket.status} />
              {slaBreached && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 bg-rose-50 dark:bg-rose-950/50 px-2 py-0.5 rounded-lg">
                  <AlertTriangle className="w-3 h-3" /> SLA Breached
                </span>
              )}
            </div>
            <h1 className="text-xl font-bold text-foreground">{ticket.subject}</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Created by {ticket.creatorType} on {new Date(ticket.createdAt).toLocaleString()}
            </p>
          </div>

          <div className="flex gap-2">
            <Button
              variant="outline"
              className="rounded-xl text-sm"
              onClick={() => setShowNoteForm(!showNoteForm)}
            >
              <StickyNote className="w-4 h-4 mr-1" /> Internal Note
            </Button>
            {ticket.status !== "Escalated" && ticket.status !== "Closed" && (
              <Button
                variant="outline"
                className="rounded-xl text-sm text-rose-600 border-rose-200 hover:bg-rose-50"
                onClick={() => escalateTicket(ticketId)}
              >
                <AlertTriangle className="w-4 h-4 mr-1" /> Escalate
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main content */}
        <div className="lg:col-span-2 space-y-4">
          {/* Description */}
          <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
            <p className="text-sm text-foreground/80 leading-relaxed">{ticket.description}</p>
            {ticket.attachmentUrls?.length > 0 && (
              <div className="mt-3 flex gap-2">
                {ticket.attachmentUrls.map((url: string, i: number) => (
                  <a key={i} href={url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary-600 underline">
                    Attachment {i + 1}
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Internal note form */}
          {showNoteForm && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-amber-50/50 dark:bg-amber-950/20 rounded-2xl border border-amber-200 dark:border-amber-800 p-4 space-y-3"
            >
              <h3 className="text-sm font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                <StickyNote className="w-4 h-4" /> Internal Note (not visible to user)
              </h3>
              <textarea
                className="w-full border border-amber-200 dark:border-amber-800 rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-amber-300 bg-background"
                rows={3}
                placeholder="Add an internal note for the team..."
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
              />
              <div className="flex gap-2">
                <Button onClick={handleNote} disabled={!noteContent.trim()} className="bg-amber-600 text-white rounded-xl hover:bg-amber-700 text-sm">
                  Add Note
                </Button>
                <Button variant="outline" className="rounded-xl text-sm" onClick={() => setShowNoteForm(false)}>Cancel</Button>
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
                  <span className="text-xs text-muted-foreground">
                    {new Date(reply.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="text-sm text-foreground/80 leading-relaxed pl-9">{reply.content}</p>
              </motion.div>
            ))}

            {ticket.replies?.length === 0 && (
              <div className="text-center py-8 text-muted-foreground text-sm">
                No replies yet. Be the first to respond.
              </div>
            )}
          </div>

          {/* Reply form */}
          {ticket.status !== "Closed" && (
            <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-4 space-y-3">
              {/* Canned responses */}
              {cannedResponses.length > 0 && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Quick responses:</p>
                  <div className="flex gap-2 flex-wrap">
                    {cannedResponses.map((cr: any) => (
                      <button
                        key={cr.id}
                        onClick={() => handleCannedResponse(cr.content)}
                        className="text-xs px-2 py-1 rounded-lg bg-muted text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                      >
                        {cr.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <textarea
                className="w-full border border-border/50 rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300 bg-background"
                rows={3}
                placeholder="Write your reply to the user..."
                value={replyContent}
                onChange={(e) => setReplyContent(e.target.value)}
              />
              <div className="flex justify-end">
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

        {/* Sidebar - ticket controls */}
        <div className="space-y-4">
          <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5 space-y-4">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Ticket Details</h3>

            <div className="space-y-3">
              <div>
                <p className="text-xs text-muted-foreground mb-1">Status</p>
                <CustomSelect
                  value={ticket.status}
                  onValueChange={(v) => updateStatus({ id: ticketId, status: v })}
                  options={statusOptions}
                  triggerClassName="rounded-xl border-border/50"
                />
              </div>

              <div>
                <p className="text-xs text-muted-foreground mb-1">Priority</p>
                <CustomSelect
                  value={ticket.priority}
                  onValueChange={(v) => updatePriority({ id: ticketId, priority: v })}
                  options={priorityOptions}
                  triggerClassName="rounded-xl border-border/50"
                />
              </div>

              <div>
                <p className="text-xs text-muted-foreground mb-1">Category</p>
                <p className="text-sm font-medium">{categoryLabels[ticket.category] || ticket.category}</p>
              </div>

              {ticket.assignedAdmin && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Assigned To</p>
                  <p className="text-sm font-medium">{ticket.assignedAdmin.name}</p>
                </div>
              )}

              {ticket.property && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Property</p>
                  <p className="text-sm font-medium">{ticket.property.name}</p>
                </div>
              )}

              {ticket.paymentReference && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Payment Reference</p>
                  <p className="text-sm font-mono">{ticket.paymentReference}</p>
                </div>
              )}
            </div>
          </div>

          {/* Timeline */}
          <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5 space-y-3">
            <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Timeline</h3>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Created</span>
                <span className="font-medium">{new Date(ticket.createdAt).toLocaleString()}</span>
              </div>
              {ticket.slaDeadline && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">SLA Deadline</span>
                  <span className={`font-medium ${slaBreached ? "text-rose-600" : ""}`}>
                    {new Date(ticket.slaDeadline).toLocaleString()}
                  </span>
                </div>
              )}
              {ticket.firstResponseAt && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">First Response</span>
                  <span className="font-medium">{new Date(ticket.firstResponseAt).toLocaleString()}</span>
                </div>
              )}
              {ticket.resolvedAt && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Resolved</span>
                  <span className="font-medium">{new Date(ticket.resolvedAt).toLocaleString()}</span>
                </div>
              )}
              {ticket.closedAt && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Closed</span>
                  <span className="font-medium">{new Date(ticket.closedAt).toLocaleString()}</span>
                </div>
              )}
            </div>
          </div>

          {/* Satisfaction */}
          {ticket.satisfactionRating && (
            <div className="bg-emerald-50 dark:bg-emerald-950/30 rounded-2xl border border-emerald-200 dark:border-emerald-800 p-4">
              <p className="text-xs text-muted-foreground mb-1">User Rating</p>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <span key={s} className={`text-lg ${s <= ticket.satisfactionRating ? "text-amber-500" : "text-muted"}`}>
                    ★
                  </span>
                ))}
              </div>
              {ticket.satisfactionComment && (
                <p className="text-sm text-emerald-700 dark:text-emerald-300 mt-1">&ldquo;{ticket.satisfactionComment}&rdquo;</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const AdminTicketDetailPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "Admin", "SupportAdmin", "SupportAgent"]}>
    <AdminTicketDetailPage />
  </RequireAdminTier>
);

export default AdminTicketDetailPageGuarded;
