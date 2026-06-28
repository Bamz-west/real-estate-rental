"use client";

import {
  useGetTenantLeasesQuery,
  useRequestLeaseRenewalMutation,
  useAcceptLeaseMutation,
  useRequestLeaseTerminationMutation,
  useGetAuthUserQuery,
  useGetSignatureQuery,
  useUploadSignatureMutation,
} from "@/state/api";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  FileText,
  Calendar,
  Home,
  RefreshCw,
  CheckCircle,
  Clock,
  XCircle,
  MapPin,
  Download,
  ShieldCheck,
  PenLine,
  X,
} from "lucide-react";
import Header from "@/components/Header";
import { motion } from "framer-motion";
import { downloadWithAuth } from "@/lib/utils";
import dynamic from "next/dynamic";

const SignaturePad = dynamic(() => import("@/components/SignaturePad"), { ssr: false });

// Renewal window mirrors the server (leaseRenewalControllers.ts): open from 60
// days before lease end through a 14-day grace after. The button is hidden
// outside this window so tenants aren't offered a renewal the API will reject.
const RENEWAL_WINDOW_BEFORE_DAYS = 60;
const RENEWAL_GRACE_AFTER_DAYS = 14;

const renewalStatusConfig: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  Requested: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500", label: "Renewal Requested" },
  Approved: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500", label: "Renewal Approved" },
  Rejected: { bg: "bg-rose-50", text: "text-rose-700", dot: "bg-rose-500", label: "Rejected" },
};

const terminationStatusConfig: Record<string, { bg: string; text: string; dot: string; label: string }> = {
  Requested: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500", label: "Termination Requested" },
  Approved: { bg: "bg-rose-50", text: "text-rose-700", dot: "bg-rose-500", label: "Terminated" },
  Rejected: { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground", label: "Termination Declined" },
};

const leaseStatusConfig: Record<string, { bg: string; text: string; label: string }> = {
  Pending: { bg: "bg-blue-50 dark:bg-blue-950/30", text: "text-blue-700 dark:text-blue-400", label: "Awaiting Signature" },
  TenantSigned: { bg: "bg-amber-50 dark:bg-amber-950/30", text: "text-amber-700 dark:text-amber-400", label: "Signed — Awaiting Manager" },
  Signed: { bg: "bg-amber-50 dark:bg-amber-950/30", text: "text-amber-700 dark:text-amber-400", label: "Signed — Pay First Rent" },
  Active: { bg: "bg-emerald-50 dark:bg-emerald-950/30", text: "text-emerald-700 dark:text-emerald-400", label: "Active" },
  Expired: { bg: "bg-muted", text: "text-muted-foreground", label: "Expired" },
  Terminated: { bg: "bg-rose-50 dark:bg-rose-950/30", text: "text-rose-700 dark:text-rose-400", label: "Terminated" },
};

const LeasesPage = () => {
  const { data: leases = [], isLoading } = useGetTenantLeasesQuery();
  const { data: authUser } = useGetAuthUserQuery();
  const cognitoId = authUser?.cognitoInfo?.userId;
  const { data: signatureData } = useGetSignatureQuery(
    { cognitoId: cognitoId!, userType: "tenant" },
    { skip: !cognitoId }
  );
  const [uploadSignature] = useUploadSignatureMutation();
  const [requestRenewal] = useRequestLeaseRenewalMutation();
  const [acceptLease] = useAcceptLeaseMutation();
  const [requestTermination] = useRequestLeaseTerminationMutation();
  const [renewingId, setRenewingId] = useState<number | null>(null);
  const [acceptingId, setAcceptingId] = useState<number | null>(null);
  const [terminatingId, setTerminatingId] = useState<number | null>(null);
  const [renewNote, setRenewNote] = useState("");
  const [renewTerm, setRenewTerm] = useState<number>(12);
  const [showNoteFor, setShowNoteFor] = useState<number | null>(null);
  const [showSignModal, setShowSignModal] = useState<number | null>(null);

  const handleRequestRenewal = async (leaseId: number) => {
    setRenewingId(leaseId);
    await requestRenewal({ id: leaseId, note: renewNote || undefined, requestedTermMonths: renewTerm });
    setRenewingId(null);
    setShowNoteFor(null);
    setRenewNote("");
    setRenewTerm(12);
  };

  // Returns true only once the signature is actually persisted server-side, so
  // the caller can safely proceed to sign the lease (the server reads the saved
  // signatureUrl from the DB). Previously a fixed 500ms timer raced the upload
  // and could trigger lease signing before the signature was stored.
  const handleSignatureSave = async (blob: Blob): Promise<boolean> => {
    if (!cognitoId) return false;
    const formData = new FormData();
    formData.append("signature", blob, "signature.png");
    try {
      await uploadSignature({ cognitoId, userType: "tenant", file: formData }).unwrap();
      return true;
    } catch {
      return false;
    }
  };

  const handleAcceptLease = async (leaseId: number) => {
    // If no signature on file, show signature modal
    if (!signatureData?.signatureUrl) {
      setShowSignModal(leaseId);
      return;
    }
    setAcceptingId(leaseId);
    await acceptLease(leaseId);
    setAcceptingId(null);
  };

  const handleSignAndAccept = async () => {
    if (!showSignModal) return;
    setAcceptingId(showSignModal);
    setShowSignModal(null);
    await acceptLease(showSignModal);
    setAcceptingId(null);
  };

  const handleRequestTermination = async (leaseId: number) => {
    const reason = window.prompt(
      "Why do you want to end this lease? (shared with your manager)"
    );
    if (reason === null) return; // cancelled
    setTerminatingId(leaseId);
    await requestTermination({ id: leaseId, reason: reason || undefined });
    setTerminatingId(null);
  };

  if (isLoading)
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );

  const now = new Date();
  const activeLeases = leases.filter((l: any) => new Date(l.endDate) >= now);
  const expiredLeases = leases.filter((l: any) => new Date(l.endDate) < now);

  const getDaysRemaining = (endDate: string) => {
    const diff = new Date(endDate).getTime() - now.getTime();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <Header title="My Leases" subTitle="View your active leases and request renewals" />

      {/* Active Leases */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Active Leases</h3>
        {activeLeases.length === 0 ? (
          <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
            <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground text-sm">No active leases</p>
          </div>
        ) : (
          activeLeases.map((lease: any, i: number) => {
            const daysLeft = getDaysRemaining(lease.endDate);
            const isExpiringSoon = daysLeft <= 30;
            const renewal = renewalStatusConfig[lease.renewalStatus];
            const isAccepted = !!lease.acceptedAt;
            // Renewal can only be requested inside the server-enforced window
            // (60 days before end → 14 days after). For active leases that means
            // daysLeft has counted down to 60 or fewer.
            const inRenewalWindow =
              daysLeft <= RENEWAL_WINDOW_BEFORE_DAYS && daysLeft >= -RENEWAL_GRACE_AFTER_DAYS;

            return (
              <motion.div
                key={lease.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className={`bg-card rounded-2xl border shadow-sm p-5 ${
                  isExpiringSoon ? "border-amber-200" : "border-border/50"
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-2">
                      <Home className="w-4 h-4 text-muted-foreground" />
                      <h3 className="font-semibold text-foreground truncate">{lease.property?.name}</h3>
                    </div>

                    {lease.property?.location && (
                      <p className="text-sm text-muted-foreground flex items-center gap-1 mb-3">
                        <MapPin className="w-3.5 h-3.5" />
                        {lease.property.location.address}, {lease.property.location.city}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-4 text-sm">
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(lease.startDate).toLocaleDateString()} — {new Date(lease.endDate).toLocaleDateString()}
                      </div>
                      <div className="font-semibold text-foreground">
                        {"\u20A6"}{lease.rent?.toLocaleString()}/mo
                      </div>
                    </div>

                    <div className="flex items-center gap-3 mt-3 flex-wrap">
                      {/* Lease Status Badge */}
                      {lease.leaseStatus && leaseStatusConfig[lease.leaseStatus] && (
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${leaseStatusConfig[lease.leaseStatus].bg} ${leaseStatusConfig[lease.leaseStatus].text}`}>
                          {leaseStatusConfig[lease.leaseStatus].label}
                        </span>
                      )}
                      {isExpiringSoon && lease.leaseStatus === "Active" && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-50 text-amber-700">
                          <Clock className="w-3 h-3" />
                          {daysLeft} days left
                        </span>
                      )}
                      {renewal && (
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${renewal.bg} ${renewal.text}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${renewal.dot}`} />
                          {renewal.label}
                        </span>
                      )}
                      {lease.terminationStatus && terminationStatusConfig[lease.terminationStatus] && (
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${terminationStatusConfig[lease.terminationStatus].bg} ${terminationStatusConfig[lease.terminationStatus].text}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${terminationStatusConfig[lease.terminationStatus].dot}`} />
                          {terminationStatusConfig[lease.terminationStatus].label}
                        </span>
                      )}
                      {isAccepted && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700">
                          <ShieldCheck className="w-3 h-3" />
                          Signed on {new Date(lease.acceptedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    {/* Sign Lease (only for Pending leases) */}
                    {(!lease.leaseStatus || lease.leaseStatus === "Pending") && !isAccepted && (
                      <Button
                        onClick={() => handleAcceptLease(lease.id)}
                        disabled={acceptingId === lease.id}
                        className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
                        size="sm"
                      >
                        <CheckCircle className="w-4 h-4 mr-1.5" />
                        {acceptingId === lease.id ? "Signing..." : "Sign Lease"}
                      </Button>
                    )}

                    {/* Download PDF */}
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-xl"
                      onClick={() =>
                        downloadWithAuth(
                          `${process.env.NEXT_PUBLIC_API_BASE_URL}/leases/${lease.id}/pdf`,
                          `lease-agreement-${lease.id}.pdf`
                        )
                      }
                    >
                      <Download className="w-4 h-4 mr-1.5" /> Download PDF
                    </Button>

                    {/* Request Renewal — only inside the renewal window */}
                    {!lease.renewalStatus && inRenewalWindow && (
                      <>
                        {showNoteFor === lease.id ? (
                          <div className="space-y-2">
                            <div>
                              <label className="text-xs font-medium text-muted-foreground">Desired renewal term</label>
                              <select
                                className="w-full mt-1 border border-border/50 rounded-xl p-2.5 text-sm bg-background focus:outline-none focus:ring-2 focus:ring-primary-300"
                                value={renewTerm}
                                onChange={(e) => setRenewTerm(Number(e.target.value))}
                              >
                                <option value={6}>6 months</option>
                                <option value={12}>1 year</option>
                                <option value={24}>2 years</option>
                              </select>
                            </div>
                            <textarea
                              className="w-full border border-border/50 rounded-xl p-2.5 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
                              rows={2}
                              placeholder="Optional note to your landlord..."
                              value={renewNote}
                              onChange={(e) => setRenewNote(e.target.value)}
                            />
                            <div className="flex gap-2">
                              <Button
                                onClick={() => handleRequestRenewal(lease.id)}
                                disabled={renewingId === lease.id}
                                className="bg-primary-700 text-white rounded-xl hover:bg-primary-800 text-sm"
                                size="sm"
                              >
                                {renewingId === lease.id ? "Sending..." : "Submit"}
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="rounded-xl"
                                onClick={() => { setShowNoteFor(null); setRenewNote(""); }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Button
                            onClick={() => setShowNoteFor(lease.id)}
                            className="bg-primary-700 text-white rounded-xl hover:bg-primary-800"
                            size="sm"
                          >
                            <RefreshCw className="w-4 h-4 mr-1.5" /> Request Renewal
                          </Button>
                        )}
                      </>
                    )}

                    {/* Request termination — active leases without a pending/approved request */}
                    {lease.leaseStatus === "Active" &&
                      lease.terminationStatus !== "Requested" &&
                      lease.terminationStatus !== "Approved" && (
                        <Button
                          onClick={() => handleRequestTermination(lease.id)}
                          disabled={terminatingId === lease.id}
                          variant="outline"
                          size="sm"
                          className="rounded-xl border-rose-300 text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          <XCircle className="w-4 h-4 mr-1.5" />
                          {terminatingId === lease.id ? "Requesting..." : "Request Termination"}
                        </Button>
                      )}
                  </div>
                </div>
              </motion.div>
            );
          })
        )}
      </div>

      {/* Expired Leases */}
      {expiredLeases.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Past Leases</h3>
          {expiredLeases.map((lease: any, i: number) => (
            <motion.div
              key={lease.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="bg-card rounded-2xl border border-border/50 shadow-sm p-5 opacity-75"
            >
              <div className="flex items-center justify-between">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-foreground truncate">{lease.property?.name}</p>
                  <p className="text-sm text-muted-foreground mt-1">
                    {new Date(lease.startDate).toLocaleDateString()} — {new Date(lease.endDate).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl"
                    onClick={() =>
                      downloadWithAuth(
                        `${process.env.NEXT_PUBLIC_API_BASE_URL}/leases/${lease.id}/pdf`,
                        `lease-agreement-${lease.id}.pdf`
                      )
                    }
                  >
                    <Download className="w-4 h-4 mr-1.5" /> PDF
                  </Button>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-muted text-muted-foreground">
                    <XCircle className="w-3 h-3" /> Expired
                  </span>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
      {/* Signature Modal */}
      {showSignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-card rounded-2xl border border-border/50 shadow-xl max-w-lg w-full p-6"
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <PenLine className="w-5 h-5 text-primary-600" />
                <h3 className="font-semibold text-foreground">Signature Required</h3>
              </div>
              <button onClick={() => setShowSignModal(null)} className="text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              You need a signature on file before signing a lease. Draw your signature below — it will be saved to your profile and used for all future lease agreements.
            </p>
            <SignaturePad
              onSave={async (blob) => {
                // Only proceed to sign once the signature is confirmed saved.
                const saved = await handleSignatureSave(blob);
                if (saved) await handleSignAndAccept();
              }}
              existingSignatureUrl={signatureData?.signatureUrl}
            />
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default LeasesPage;
