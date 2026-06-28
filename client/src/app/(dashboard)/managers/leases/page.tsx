"use client";

import { useState } from "react";
import {
  useGetLeasesQuery,
  useCounterSignLeaseMutation,
  useReviewLeaseTerminationMutation,
  useReleaseLeaseUnitMutation,
  useGetAuthUserQuery,
  useGetSignatureQuery,
  useUploadSignatureMutation,
} from "@/state/api";
import { Button } from "@/components/ui/button";
import {
  FileText,
  Calendar,
  Home,
  CheckCircle,
  Clock,
  MapPin,
  Download,
  PenLine,
  X,
  User,
  Phone,
  Mail,
} from "lucide-react";
import Header from "@/components/Header";
import { motion } from "framer-motion";
import { downloadWithAuth } from "@/lib/utils";
import dynamic from "next/dynamic";

const SignaturePad = dynamic(() => import("@/components/SignaturePad"), {
  ssr: false,
});

const leaseStatusConfig: Record<
  string,
  { bg: string; text: string; label: string }
> = {
  Pending: {
    bg: "bg-blue-50 dark:bg-blue-950/30",
    text: "text-blue-700 dark:text-blue-400",
    label: "Awaiting Tenant Signature",
  },
  TenantSigned: {
    bg: "bg-amber-50 dark:bg-amber-950/30",
    text: "text-amber-700 dark:text-amber-400",
    label: "Tenant Signed — Awaiting Your Co-Signature",
  },
  Active: {
    bg: "bg-emerald-50 dark:bg-emerald-950/30",
    text: "text-emerald-700 dark:text-emerald-400",
    label: "Active",
  },
  Expired: {
    bg: "bg-muted",
    text: "text-muted-foreground",
    label: "Expired",
  },
  Terminated: {
    bg: "bg-rose-50 dark:bg-rose-950/30",
    text: "text-rose-700 dark:text-rose-400",
    label: "Terminated",
  },
};

type FilterTab = "all" | "pending" | "active" | "expired";

const ManagerLeasesPage = () => {
  const { data: leases = [], isLoading } = useGetLeasesQuery(0);
  const { data: authUser } = useGetAuthUserQuery();
  const cognitoId = authUser?.cognitoInfo?.userId;
  const { data: signatureData } = useGetSignatureQuery(
    { cognitoId: cognitoId!, userType: "manager" },
    { skip: !cognitoId }
  );
  const [uploadSignature] = useUploadSignatureMutation();
  const [counterSign] = useCounterSignLeaseMutation();
  const [reviewTermination] = useReviewLeaseTerminationMutation();
  const [releaseUnit] = useReleaseLeaseUnitMutation();
  const [signingId, setSigningId] = useState<number | null>(null);
  const [terminationActionId, setTerminationActionId] = useState<number | null>(null);
  const [showSignModal, setShowSignModal] = useState<number | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterTab>("all");

  const now = new Date();

  const filteredLeases = leases.filter((lease: any) => {
    switch (activeFilter) {
      case "pending":
        return (
          lease.leaseStatus === "Pending" ||
          lease.leaseStatus === "TenantSigned"
        );
      case "active":
        return (
          lease.leaseStatus === "Active" && new Date(lease.endDate) >= now
        );
      case "expired":
        return (
          new Date(lease.endDate) < now ||
          lease.leaseStatus === "Expired" ||
          lease.leaseStatus === "Terminated"
        );
      default:
        return true;
    }
  });

  const counts = {
    all: leases.length,
    pending: leases.filter(
      (l: any) =>
        l.leaseStatus === "Pending" || l.leaseStatus === "TenantSigned"
    ).length,
    active: leases.filter(
      (l: any) =>
        l.leaseStatus === "Active" && new Date(l.endDate) >= now
    ).length,
    expired: leases.filter(
      (l: any) =>
        new Date(l.endDate) < now ||
        l.leaseStatus === "Expired" ||
        l.leaseStatus === "Terminated"
    ).length,
  };

  // Returns true only once the signature is persisted server-side, so co-signing
  // (which reads the manager's saved signatureUrl from the DB) never runs before
  // the upload finishes. Replaces a fragile 500ms timer that could race it.
  const handleSignatureSave = async (blob: Blob): Promise<boolean> => {
    if (!cognitoId) return false;
    const formData = new FormData();
    formData.append("signature", blob, "signature.png");
    try {
      await uploadSignature({ cognitoId, userType: "manager", file: formData }).unwrap();
      return true;
    } catch {
      return false;
    }
  };

  const handleCounterSign = async (leaseId: number) => {
    if (!signatureData?.signatureUrl) {
      setShowSignModal(leaseId);
      return;
    }
    setSigningId(leaseId);
    await counterSign(leaseId);
    setSigningId(null);
  };

  const handleReleaseUnit = async (leaseId: number, unitId: number) => {
    if (!window.confirm("Release this unit from the lease? Rent and remaining payments will be reduced to the new unit count.")) return;
    await releaseUnit({ id: leaseId, unitId });
  };

  const handleReviewTermination = async (leaseId: number, action: "approve" | "reject") => {
    let note: string | undefined;
    if (action === "reject") {
      note = window.prompt("Reason for declining (shared with the tenant):") || undefined;
      if (note === undefined) return; // cancelled
    } else if (
      !window.confirm("Approve termination? The lease will end, its units freed, and any deposit enters the release window.")
    ) {
      return;
    }
    setTerminationActionId(leaseId);
    await reviewTermination({ id: leaseId, action, note });
    setTerminationActionId(null);
  };

  const handleSignAndCounterSign = async () => {
    if (!showSignModal) return;
    setSigningId(showSignModal);
    setShowSignModal(null);
    await counterSign(showSignModal);
    setSigningId(null);
  };

  const getDaysRemaining = (endDate: string) => {
    const diff = new Date(endDate).getTime() - now.getTime();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  };

  if (isLoading)
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <Header
        title="Leases"
        subTitle="Review, co-sign, and manage your tenant leases"
      />

      {/* Filter Tabs */}
      <div className="flex gap-1 border-b border-border">
        {(
          [
            { key: "all", label: "All" },
            { key: "pending", label: "Pending" },
            { key: "active", label: "Active" },
            { key: "expired", label: "Past" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveFilter(tab.key)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              activeFilter === tab.key
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
            {counts[tab.key] > 0 && (
              <span className="ml-1.5 text-xs bg-muted px-1.5 py-0.5 rounded-full">
                {counts[tab.key]}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Leases List */}
      {filteredLeases.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <FileText className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No leases found</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredLeases.map((lease: any, i: number) => {
            const daysLeft = getDaysRemaining(lease.endDate);
            const isExpiringSoon =
              daysLeft <= 30 && daysLeft > 0 && lease.leaseStatus === "Active";
            const isExpired = new Date(lease.endDate) < now;
            const needsCounterSign = lease.leaseStatus === "TenantSigned";
            const statusCfg =
              leaseStatusConfig[lease.leaseStatus] ||
              leaseStatusConfig["Pending"];

            return (
              <motion.div
                key={lease.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className={`bg-card rounded-2xl border shadow-sm p-5 ${
                  needsCounterSign
                    ? "border-amber-300 dark:border-amber-700"
                    : isExpiringSoon
                    ? "border-amber-200"
                    : "border-border/50"
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    {/* Property Name */}
                    <div className="flex items-center gap-2 mb-2">
                      <Home className="w-4 h-4 text-muted-foreground" />
                      <h3 className="font-semibold text-foreground truncate">
                        {lease.property?.name}
                      </h3>
                      {lease.unitsLeased > 1 ? (
                        <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-primary-50 text-primary-700 dark:bg-primary-950/30 dark:text-primary-400">
                          {lease.unitsLeased} units{lease.unitNumbers ? ` · ${lease.unitNumbers}` : ""}
                        </span>
                      ) : lease.unitNumber ? (
                        <span className="text-xs text-muted-foreground">
                          Unit {lease.unitNumber}
                        </span>
                      ) : null}
                    </div>

                    {/* Location */}
                    {lease.property?.location && (
                      <p className="text-sm text-muted-foreground flex items-center gap-1 mb-3">
                        <MapPin className="w-3.5 h-3.5" />
                        {lease.property.location.address},{" "}
                        {lease.property.location.city}
                      </p>
                    )}

                    {/* Tenant Info */}
                    {lease.tenant && (
                      <div className="bg-muted/50 rounded-xl p-3 mb-3">
                        <div className="flex items-center gap-2 mb-1">
                          <User className="w-3.5 h-3.5 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground">
                            {lease.tenant.name}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          {lease.tenant.email && (
                            <span className="flex items-center gap-1">
                              <Mail className="w-3 h-3" />
                              {lease.tenant.email}
                            </span>
                          )}
                          {lease.tenant.phoneNumber && (
                            <span className="flex items-center gap-1">
                              <Phone className="w-3 h-3" />
                              {lease.tenant.phoneNumber}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Lease Details */}
                    <div className="flex flex-wrap gap-4 text-sm">
                      <div className="flex items-center gap-1.5 text-muted-foreground">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(lease.startDate).toLocaleDateString()} —{" "}
                        {new Date(lease.endDate).toLocaleDateString()}
                      </div>
                      <div className="font-semibold text-foreground">
                        {"\u20A6"}
                        {lease.rent?.toLocaleString()}/mo
                      </div>
                    </div>

                    {/* Pending termination request */}
                    {lease.terminationStatus === "Requested" && (
                      <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/20 dark:border-rose-900 p-3">
                        <p className="text-sm font-medium text-rose-700 dark:text-rose-400">
                          Tenant requested to end this lease
                        </p>
                        {lease.terminationReason && (
                          <p className="text-xs text-muted-foreground mt-0.5">
                            &ldquo;{lease.terminationReason}&rdquo;
                          </p>
                        )}
                        <div className="flex gap-2 mt-2">
                          <Button
                            size="sm"
                            onClick={() => handleReviewTermination(lease.id, "approve")}
                            disabled={terminationActionId === lease.id}
                            className="bg-rose-600 text-white rounded-xl hover:bg-rose-700"
                          >
                            Approve &amp; terminate
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleReviewTermination(lease.id, "reject")}
                            disabled={terminationActionId === lease.id}
                            className="rounded-xl"
                          >
                            Decline
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Release a single unit (partial cancellation) — multi-unit active leases */}
                    {lease.leaseStatus === "Active" &&
                      lease.unitsLeased > 1 &&
                      lease.occupiedUnits?.length > 1 && (
                        <div className="mt-3 flex items-center gap-2">
                          <span className="text-xs text-muted-foreground">Release one unit:</span>
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              const unitId = Number(e.target.value);
                              if (unitId) handleReleaseUnit(lease.id, unitId);
                              e.target.value = "";
                            }}
                            className="px-2 py-1 rounded-lg border border-border bg-card text-xs text-foreground"
                          >
                            <option value="">Choose unit…</option>
                            {lease.occupiedUnits.map((u: any) => (
                              <option key={u.id} value={u.id}>{u.label}</option>
                            ))}
                          </select>
                        </div>
                      )}

                    {/* Status Badges */}
                    <div className="flex items-center gap-3 mt-3 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium ${statusCfg.bg} ${statusCfg.text}`}
                      >
                        {statusCfg.label}
                      </span>
                      {isExpiringSoon && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-50 text-amber-700">
                          <Clock className="w-3 h-3" />
                          {daysLeft} days left
                        </span>
                      )}
                      {lease.managerSignedAt && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400">
                          <CheckCircle className="w-3 h-3" />
                          Co-signed{" "}
                          {new Date(
                            lease.managerSignedAt
                          ).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-col gap-2">
                    {/* Co-Sign (only when tenant has signed) */}
                    {needsCounterSign && (
                      <Button
                        onClick={() => handleCounterSign(lease.id)}
                        disabled={signingId === lease.id}
                        className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
                        size="sm"
                      >
                        <PenLine className="w-4 h-4 mr-1.5" />
                        {signingId === lease.id
                          ? "Signing..."
                          : "Co-Sign Lease"}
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
                  </div>
                </div>
              </motion.div>
            );
          })}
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
                <h3 className="font-semibold text-foreground">
                  Signature Required
                </h3>
              </div>
              <button
                onClick={() => setShowSignModal(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              You need a signature on file before co-signing a lease. Draw your
              signature below — it will be saved to your profile and used for
              all future lease agreements.
            </p>
            <SignaturePad
              onSave={async (blob) => {
                // Only co-sign once the signature is confirmed saved.
                const saved = await handleSignatureSave(blob);
                if (saved) await handleSignAndCounterSign();
              }}
              existingSignatureUrl={signatureData?.signatureUrl}
            />
          </motion.div>
        </div>
      )}
    </div>
  );
};

export default ManagerLeasesPage;
