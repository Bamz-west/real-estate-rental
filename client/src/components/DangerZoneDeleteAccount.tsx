"use client";

import { useState } from "react";
import {
  useRequestAccountDeletionMutation,
  useCancelAccountDeletionMutation,
  useGetDeletionStatusQuery,
} from "@/state/api";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import DataPrivacyCard from "@/components/DataPrivacyCard";

const DangerZoneDeleteAccount = () => {
  const { data: deletionStatus, refetch } = useGetDeletionStatusQuery();
  const [requestDeletion, { isLoading: requesting }] = useRequestAccountDeletionMutation();
  const [cancelDeletion, { isLoading: cancelling }] = useCancelAccountDeletionMutation();

  const [showConfirm, setShowConfirm] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmText, setConfirmText] = useState("");

  const isScheduled = deletionStatus?.status === "Scheduled";
  const scheduledFor = deletionStatus?.scheduledFor
    ? new Date(deletionStatus.scheduledFor)
    : null;

  const handleDelete = async () => {
    if (confirmText !== "DELETE") return;
    await requestDeletion({ reason: reason || undefined });
    setShowConfirm(false);
    setConfirmText("");
    setReason("");
    refetch();
  };

  const handleCancel = async () => {
    await cancelDeletion();
    refetch();
  };

  return (
    <>
    <DataPrivacyCard />
    <div className="mx-8 mb-8 border border-rose-200 dark:border-rose-800 rounded-xl overflow-hidden">
      <div className="bg-rose-50 dark:bg-rose-950/30 px-5 py-3 border-b border-rose-200 dark:border-rose-800">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600" />
          <h3 className="text-sm font-semibold text-rose-700 dark:text-rose-400">Danger Zone</h3>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {isScheduled && scheduledFor ? (
          <div className="space-y-3">
            <p className="text-sm text-foreground">
              Your account is scheduled for deletion on{" "}
              <span className="font-semibold">
                {scheduledFor.toLocaleDateString("en-NG", { year: "numeric", month: "long", day: "numeric" })}
              </span>.
            </p>
            <p className="text-xs text-muted-foreground">
              After this date, your personal data will be anonymized. Financial records (payments, leases, payouts)
              will be retained for regulatory compliance.
            </p>
            <Button
              onClick={handleCancel}
              disabled={cancelling}
              variant="outline"
              size="sm"
              className="rounded-xl border-rose-300 text-rose-700 hover:bg-rose-50"
            >
              {cancelling ? "Cancelling..." : "Cancel Deletion"}
            </Button>
          </div>
        ) : (
          <>
            <div>
              <p className="text-sm text-foreground">
                Permanently delete your account and anonymize your personal data.
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                A 30-day grace period applies. Financial records are retained for NDPR/NIBSS compliance.
                Active leases must be completed first.
              </p>
            </div>

            {!showConfirm ? (
              <Button
                onClick={() => setShowConfirm(true)}
                variant="outline"
                size="sm"
                className="rounded-xl border-rose-300 text-rose-700 hover:bg-rose-50"
              >
                <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                Delete My Account
              </Button>
            ) : (
              <div className="space-y-3 p-4 bg-rose-50/50 dark:bg-rose-950/20 rounded-xl border border-rose-200 dark:border-rose-800">
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">
                    Reason (optional)
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Why are you leaving?"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-muted-foreground mb-1">
                    Type <span className="font-mono font-bold">DELETE</span> to confirm
                  </label>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="DELETE"
                    className="w-full px-3 py-2 rounded-lg border border-border bg-card text-sm font-mono"
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    onClick={handleDelete}
                    disabled={confirmText !== "DELETE" || requesting}
                    size="sm"
                    className="bg-rose-600 text-white rounded-xl hover:bg-rose-700 disabled:opacity-40"
                  >
                    {requesting ? "Processing..." : "Confirm Deletion"}
                  </Button>
                  <Button
                    onClick={() => { setShowConfirm(false); setConfirmText(""); setReason(""); }}
                    variant="outline"
                    size="sm"
                    className="rounded-xl"
                  >
                    <X className="w-3.5 h-3.5 mr-1" />
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
    </>
  );
};

export default DangerZoneDeleteAccount;
