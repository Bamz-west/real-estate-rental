"use client";

import {
  useGetRenewalRequestsQuery,
  useProcessLeaseRenewalMutation,
} from "@/state/api";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  RefreshCw,
  CheckCircle,
  XCircle,
  Calendar,
  Home,
  User,
  Phone,
  Mail,
} from "lucide-react";
import Header from "@/components/Header";
import { motion } from "framer-motion";

const RenewalsPage = () => {
  const { data: requests = [], isLoading } = useGetRenewalRequestsQuery();
  const [processRenewal] = useProcessLeaseRenewalMutation();
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [newRent, setNewRent] = useState("");
  const [duration, setDuration] = useState("12");

  const handleApprove = async (leaseId: number) => {
    await processRenewal({
      id: leaseId,
      action: "approve",
      newRent: newRent ? Number(newRent) : undefined,
      durationMonths: Number(duration),
    });
    setExpandedId(null);
    setNewRent("");
  };

  const handleReject = async (leaseId: number) => {
    await processRenewal({ id: leaseId, action: "reject" });
  };

  if (isLoading)
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <Header title="Lease Renewals" subTitle="Review and process tenant renewal requests" />

      {requests.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <RefreshCw className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No pending renewal requests</p>
          <p className="text-muted-foreground text-xs mt-1">Requests will appear here when tenants request renewals</p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((lease: any, i: number) => (
            <motion.div
              key={lease.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="bg-card rounded-2xl border border-amber-200 shadow-sm p-5"
            >
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2">
                    <Home className="w-4 h-4 text-muted-foreground" />
                    <h3 className="font-semibold text-foreground">{lease.property?.name}</h3>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium bg-amber-50 text-amber-700">
                      <RefreshCw className="w-3 h-3" /> Renewal Requested
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground mb-2">
                    <span className="flex items-center gap-1">
                      <User className="w-3.5 h-3.5" /> {lease.tenant?.name}
                    </span>
                    <span className="flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5" /> {lease.tenant?.email}
                    </span>
                    {lease.tenant?.phoneNumber && (
                      <span className="flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" /> {lease.tenant.phoneNumber}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-4 text-sm">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Calendar className="w-3.5 h-3.5" />
                      Current: {new Date(lease.startDate).toLocaleDateString()} — {new Date(lease.endDate).toLocaleDateString()}
                    </span>
                    <span className="font-semibold text-foreground">
                      {"\u20A6"}{lease.rent?.toLocaleString()}/mo
                    </span>
                  </div>

                  {lease.renewalNote && (
                    <p className="text-sm text-muted-foreground mt-2 bg-muted rounded-xl p-3 italic">
                      &ldquo;{lease.renewalNote}&rdquo;
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2 shrink-0">
                  {expandedId === lease.id ? (
                    <div className="space-y-3 min-w-[200px]">
                      <div>
                        <label className="text-xs font-medium text-muted-foreground mb-1 block">New Rent ({"\u20A6"}, optional)</label>
                        <Input
                          type="number"
                          placeholder={String(lease.rent)}
                          value={newRent}
                          onChange={(e) => setNewRent(e.target.value)}
                          className="rounded-xl border-border/50"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium text-muted-foreground mb-1 block">Duration (months)</label>
                        <Input
                          type="number"
                          value={duration}
                          onChange={(e) => setDuration(e.target.value)}
                          className="rounded-xl border-border/50"
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 flex-1"
                          onClick={() => handleApprove(lease.id)}
                        >
                          <CheckCircle className="w-3.5 h-3.5 mr-1" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="rounded-xl"
                          onClick={() => setExpandedId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
                        onClick={() => { setExpandedId(lease.id); setNewRent(""); setDuration("12"); }}
                      >
                        <CheckCircle className="w-3.5 h-3.5 mr-1" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="rounded-xl text-rose-600 border-rose-200 hover:bg-rose-50"
                        onClick={() => handleReject(lease.id)}
                      >
                        <XCircle className="w-3.5 h-3.5 mr-1" /> Reject
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

export default RenewalsPage;
