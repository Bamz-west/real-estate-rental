"use client";

import {
  useGetAllOwnershipVerificationsQuery,
  useReviewOwnershipVerificationMutation,
} from "@/state/api";
import { useState } from "react";
import {
  ShieldCheck,
  FileText,
  ExternalLink,
  CheckCircle,
  XCircle,
  Clock,
  User,
  Building,
} from "lucide-react";

const STATUSES = ["Pending", "Verified", "Rejected"] as const;

const docTypeLabels: Record<string, string> = {
  CofO: "Certificate of Occupancy",
  DeedOfAssignment: "Deed of Assignment",
  SurveyPlan: "Survey Plan",
  Receipt: "Purchase Receipt",
  AuthorizationToLet: "Authorization-to-Let",
  ManagementAgreement: "Management Agreement",
  PowerOfAttorney: "Power of Attorney",
};

// Ownership & authority document review. Shared between the top-level admin
// Ownership tab (/admin/ownership) and the PropertyOps console
// (/admin/ops/ownership) so the two never drift.
const OwnershipReview = () => {
  const [status, setStatus] = useState<string>("Pending");
  const { data: verifications = [], isLoading } =
    useGetAllOwnershipVerificationsQuery({ status });
  const [review, { isLoading: reviewing }] = useReviewOwnershipVerificationMutation();
  const [actionId, setActionId] = useState<number | null>(null);

  const handleReview = async (id: number, action: "approve" | "reject") => {
    let reviewNotes: string | undefined;
    if (action === "reject") {
      reviewNotes = window.prompt("Reason for rejection (shared with submitter):") || undefined;
      if (reviewNotes === undefined) return; // cancelled
    }
    setActionId(id);
    await review({ id, action, reviewNotes }).unwrap().catch(() => {});
    setActionId(null);
  };

  const statusBadge = (s: string) => {
    const cfg =
      s === "Verified"
        ? { icon: CheckCircle, cls: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400" }
        : s === "Rejected"
        ? { icon: XCircle, cls: "bg-rose-50 text-rose-700 dark:bg-rose-950/30 dark:text-rose-400" }
        : { icon: Clock, cls: "bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400" };
    const Icon = cfg.icon;
    return (
      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${cfg.cls}`}>
        <Icon className="w-3 h-3" /> {s}
      </span>
    );
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <ShieldCheck className="w-6 h-6" /> Ownership & Authority Review
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Approve a property&apos;s ownership or authority-to-let document before its
          listing can go live. Open each document, confirm it names the submitter and
          matches the property, then approve or reject.
        </p>
      </div>

      {/* Status filter */}
      <div className="flex gap-2">
        {STATUSES.map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
              status === s
                ? "border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-950/20 dark:text-primary-400"
                : "border-border/50 bg-card hover:border-border text-muted-foreground"
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="py-12 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : verifications.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No {status.toLowerCase()} documents.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {verifications.map((v: any) => (
            <div key={v.id} className="bg-card border border-border/50 rounded-2xl p-5">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex items-center gap-2">
                    <Building className="w-4 h-4 text-muted-foreground" />
                    <span className="font-semibold text-foreground">
                      {v.property?.name || `Property #${v.propertyId}`}
                    </span>
                    {statusBadge(v.status)}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {docTypeLabels[v.documentType] || v.documentType}
                    <span className="mx-2">·</span>
                    <span className="capitalize">{v.submitterRole || "landlord"}</span> submission
                  </p>
                  {v.landlord && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <User className="w-3 h-3" /> {v.landlord.name} ({v.landlord.email})
                    </p>
                  )}
                  {v.reviewNotes && (
                    <p className="text-xs text-muted-foreground italic">Note: {v.reviewNotes}</p>
                  )}
                  <a
                    href={v.documentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm text-primary-700 dark:text-primary-400 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> View document
                  </a>
                </div>

                {v.status === "Pending" && (
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={() => handleReview(v.id, "approve")}
                      disabled={reviewing && actionId === v.id}
                      className="px-4 py-2 rounded-xl text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => handleReview(v.id, "reject")}
                      disabled={reviewing && actionId === v.id}
                      className="px-4 py-2 rounded-xl text-sm font-medium border border-rose-300 text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default OwnershipReview;
