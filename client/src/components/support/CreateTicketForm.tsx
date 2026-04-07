"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomSelect } from "@/components/ui/custom-select";
import { useCreateTicketMutation } from "@/state/api";
import { motion } from "framer-motion";

const CATEGORIES = [
  { value: "PaymentNotReflected", label: "Payment Not Reflected" },
  { value: "CautionFeeDispute", label: "Caution Fee Dispute" },
  { value: "RentDispute", label: "Rent Dispute" },
  { value: "AgentVerificationIssue", label: "Agent Verification Issue" },
  { value: "PropertyIssue", label: "Property Issue" },
  { value: "LeaseDispute", label: "Lease Dispute" },
  { value: "RefundDelay", label: "Refund Delay" },
  { value: "AccountAccess", label: "Account Access" },
  { value: "ListingProblem", label: "Listing Problem" },
  { value: "BookingIssue", label: "Booking Issue" },
  { value: "GeneralInquiry", label: "General Inquiry" },
  { value: "Other", label: "Other" },
];

const PRIORITIES = [
  { value: "Low", label: "Low" },
  { value: "Medium", label: "Medium" },
  { value: "High", label: "High" },
  { value: "Urgent", label: "Urgent" },
];

interface CreateTicketFormProps {
  onClose: () => void;
}

const CreateTicketForm = ({ onClose }: CreateTicketFormProps) => {
  const [createTicket] = useCreateTicketMutation();
  const [form, setForm] = useState({
    subject: "",
    description: "",
    category: "GeneralInquiry",
    priority: "Medium",
  });

  const handleSubmit = async () => {
    if (!form.subject || !form.description) return;
    await createTicket(form);
    onClose();
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="bg-card rounded-2xl border border-border/50 shadow-sm p-6 space-y-4"
    >
      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
        Submit a Support Ticket
      </h3>

      <CustomSelect
        value={form.category}
        onValueChange={(v) => setForm((p) => ({ ...p, category: v }))}
        placeholder="Select Category"
        options={CATEGORIES}
        triggerClassName="rounded-xl border-border/50"
      />

      <Input
        placeholder="Subject (e.g. Payment not showing after transfer)"
        value={form.subject}
        onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
        className="rounded-xl border-border/50"
      />

      <textarea
        className="w-full border border-border/50 rounded-xl p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300 bg-background"
        rows={4}
        placeholder="Describe your issue in detail..."
        value={form.description}
        onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
      />

      <CustomSelect
        value={form.priority}
        onValueChange={(v) => setForm((p) => ({ ...p, priority: v }))}
        options={PRIORITIES}
        triggerClassName="rounded-xl border-border/50"
      />

      <div className="flex gap-2">
        <Button
          onClick={handleSubmit}
          disabled={!form.subject || !form.description}
          className="bg-primary-700 text-white rounded-xl hover:bg-primary-800"
        >
          Submit Ticket
        </Button>
        <Button variant="outline" className="rounded-xl" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </motion.div>
  );
};

export default CreateTicketForm;
