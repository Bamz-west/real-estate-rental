"use client";

import { useState } from "react";
import { useGetMyTicketsQuery } from "@/state/api";
import { Button } from "@/components/ui/button";
import { LifeBuoy, Plus } from "lucide-react";
import Header from "@/components/Header";
import TicketList from "@/components/support/TicketList";
import CreateTicketForm from "@/components/support/CreateTicketForm";
import FaqAccordion from "@/components/support/FaqAccordion";

const statusFilters = ["All", "Open", "AwaitingUser", "AwaitingAgent", "Resolved", "Closed"];
const statusFilterLabels: Record<string, string> = {
  All: "All",
  Open: "Open",
  AwaitingUser: "Awaiting You",
  AwaitingAgent: "Awaiting Agent",
  Resolved: "Resolved",
  Closed: "Closed",
};

const TenantSupportPage = () => {
  const [showForm, setShowForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState("All");
  const [page, setPage] = useState(1);

  const { data, isLoading } = useGetMyTicketsQuery({
    page,
    status: statusFilter === "All" ? undefined : statusFilter,
  });

  const tickets = data?.tickets || [];
  const totalPages = data?.pages || 1;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex justify-between items-start">
        <Header title="Support" subTitle="Get help with your account, payments, or property issues" />
        <Button
          onClick={() => setShowForm(!showForm)}
          className="bg-primary-700 text-white rounded-xl hover:bg-primary-800"
        >
          <Plus className="w-4 h-4 mr-1.5" /> New Ticket
        </Button>
      </div>

      {showForm && <CreateTicketForm onClose={() => setShowForm(false)} />}

      <FaqAccordion />

      {/* Status filter tabs */}
      <div className="flex gap-2 flex-wrap">
        {statusFilters.map((s) => (
          <button
            key={s}
            onClick={() => { setStatusFilter(s); setPage(1); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              statusFilter === s
                ? "bg-primary-700 text-white"
                : "bg-muted text-muted-foreground hover:bg-accent"
            }`}
          >
            {statusFilterLabels[s]}
          </button>
        ))}
      </div>

      {tickets.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <LifeBuoy className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No support tickets yet</p>
          <p className="text-muted-foreground text-xs mt-1">Create a ticket when you need help</p>
        </div>
      ) : (
        <>
          <TicketList tickets={tickets} basePath="/tenants/support" />

          {totalPages > 1 && (
            <div className="flex justify-center gap-2">
              <Button
                variant="outline"
                className="rounded-xl text-sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                Previous
              </Button>
              <span className="flex items-center text-sm text-muted-foreground px-3">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                className="rounded-xl text-sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default TenantSupportPage;
