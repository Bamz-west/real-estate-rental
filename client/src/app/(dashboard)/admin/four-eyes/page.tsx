"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import {
  useGetFourEyesQueueQuery,
  useApproveFourEyesMutation,
  useRejectFourEyesMutation,
} from "@/state/api";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ShieldCheck, X, Check } from "lucide-react";

const TABS = ["Pending", "Approved", "Rejected", "Expired", "Executed"] as const;

const AdminFourEyesPage = () => {
  const [tab, setTab] = useState<typeof TABS[number]>("Pending");
  const { data: items = [], isLoading } = useGetFourEyesQueueQuery({ status: tab });
  const [approve] = useApproveFourEyesMutation();
  const [reject] = useRejectFourEyesMutation();
  const [reasonByid, setReasonByid] = useState<Record<number, string>>({});

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <ShieldCheck className="w-6 h-6" /> Four-Eyes Approvals
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Sensitive actions queued for a second admin to sign off. The original proposer cannot also approve.
        </p>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap transition-all ${
              tab === t
                ? "bg-primary-700 text-white shadow-sm"
                : "bg-card text-muted-foreground border border-border/50 hover:bg-muted"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="py-12 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-card border border-border/50 rounded-xl p-8 text-center text-sm text-muted-foreground">
          No {tab.toLowerCase()} approvals.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item: any) => (
            <div key={item.id} className="bg-card border border-border/50 rounded-xl p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-muted-foreground">{new Date(item.proposedAt).toLocaleString()}</p>
                  <h3 className="font-semibold text-foreground font-mono text-sm mt-1">{item.action}</h3>
                  {item.proposalReason && (
                    <p className="text-sm text-muted-foreground mt-1">{item.proposalReason}</p>
                  )}
                  <p className="text-xs text-muted-foreground mt-2">
                    Proposed by <span className="font-mono">{item.proposedBy}</span>
                    {item.amountKobo ? <> · ₦{(Number(item.amountKobo) / 100).toLocaleString()}</> : null}
                  </p>
                  <pre className="mt-3 text-xs bg-muted/40 rounded-lg p-3 overflow-x-auto max-h-40">
                    {JSON.stringify(item.payload, null, 2)}
                  </pre>
                </div>
                {tab === "Pending" && (
                  <div className="flex flex-col gap-2 min-w-[200px]">
                    <input
                      placeholder="Reject reason (optional)"
                      value={reasonByid[item.id] ?? ""}
                      onChange={(e) => setReasonByid((m) => ({ ...m, [item.id]: e.target.value }))}
                      className="px-2 py-1.5 text-xs rounded-lg border border-border/50 bg-background"
                    />
                    <Button
                      size="sm"
                      onClick={() => approve(item.id)}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs rounded-lg"
                    >
                      <Check className="w-3.5 h-3.5 mr-1" /> Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => reject({ id: item.id, reason: reasonByid[item.id] })}
                      className="text-xs rounded-lg"
                    >
                      <X className="w-3.5 h-3.5 mr-1" /> Reject
                    </Button>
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

const AdminFourEyesPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin", "FinanceAdmin"]}>
    <AdminFourEyesPage />
  </RequireAdminTier>
);

export default AdminFourEyesPageGuarded;
