"use client";

import {
  useGetManagerMaintenanceRequestsQuery,
  useUpdateMaintenanceStatusMutation,
} from "@/state/api";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/ui/custom-select";
import {
  Wrench,
  Clock,
  CheckCircle,
  User,
  Phone,
  Home,
  AlertTriangle,
} from "lucide-react";
import Header from "@/components/Header";
import { motion } from "framer-motion";

const statusConfig: Record<string, { bg: string; text: string; dot: string }> = {
  Submitted: { bg: "bg-blue-50", text: "text-blue-700", dot: "bg-blue-500" },
  Acknowledged: { bg: "bg-amber-50", text: "text-amber-700", dot: "bg-amber-500" },
  InProgress: { bg: "bg-orange-50", text: "text-orange-700", dot: "bg-orange-500" },
  Completed: { bg: "bg-emerald-50", text: "text-emerald-700", dot: "bg-emerald-500" },
  Cancelled: { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
};

const priorityConfig: Record<string, { color: string; bg: string }> = {
  Low: { color: "text-muted-foreground", bg: "bg-muted" },
  Medium: { color: "text-amber-700", bg: "bg-amber-50" },
  High: { color: "text-orange-700", bg: "bg-orange-50" },
  Emergency: { color: "text-rose-700", bg: "bg-rose-50" },
};

const ManagerMaintenancePage = () => {
  const { data: requests = [], isLoading } = useGetManagerMaintenanceRequestsQuery();
  const [updateStatus] = useUpdateMaintenanceStatusMutation();
  const [filter, setFilter] = useState("all");

  const handleStatusUpdate = async (id: number, status: string) => {
    await updateStatus({ id, status });
  };

  const filtered = filter === "all"
    ? requests
    : requests.filter((r: any) => r.status === filter);

  const counts = {
    all: requests.length,
    Submitted: requests.filter((r: any) => r.status === "Submitted").length,
    InProgress: requests.filter((r: any) => r.status === "InProgress").length,
    Completed: requests.filter((r: any) => r.status === "Completed").length,
  };

  if (isLoading)
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <Header title="Maintenance Requests" subTitle="Review and manage tenant maintenance issues" />

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(["all", "Submitted", "InProgress", "Completed"] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => setFilter(tab)}
            className={`px-4 py-2 rounded-xl text-sm font-medium transition-colors ${
              filter === tab
                ? "bg-primary-700 text-white"
                : "bg-card text-muted-foreground border border-border/50 hover:bg-muted"
            }`}
          >
            {tab === "all" ? "All" : tab === "InProgress" ? "In Progress" : tab}
            <span className="ml-1.5 text-xs opacity-70">({counts[tab as keyof typeof counts] || 0})</span>
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
          <Wrench className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No maintenance requests</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((req: any, i: number) => {
            const status = statusConfig[req.status] || statusConfig.Submitted;
            const priority = priorityConfig[req.priority] || priorityConfig.Medium;

            return (
              <motion.div
                key={req.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className={`bg-card rounded-2xl border shadow-sm p-5 ${
                  req.priority === "Emergency" ? "border-rose-200" : "border-border/50"
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold text-foreground">{req.title}</h3>
                      {req.priority === "Emergency" && (
                        <AlertTriangle className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground mb-3">
                      <span className="flex items-center gap-1">
                        <Home className="w-3.5 h-3.5" /> {req.property?.name}
                      </span>
                      <span className="flex items-center gap-1">
                        <User className="w-3.5 h-3.5" /> {req.tenant?.name}
                      </span>
                      {req.tenant?.phoneNumber && (
                        <span className="flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5" /> {req.tenant.phoneNumber}
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-muted-foreground mb-3 leading-relaxed">{req.description}</p>

                    {req.photoUrls?.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-3">
                        {req.photoUrls.map((url: string, idx: number) => (
                          <a key={idx} href={url} target="_blank" rel="noopener noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={url} alt={`Issue photo ${idx + 1}`} className="w-16 h-16 object-cover rounded-xl border border-border/50 hover:opacity-80 transition-opacity" />
                          </a>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${status.bg} ${status.text}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                        {req.status === "InProgress" ? "In Progress" : req.status}
                      </span>
                      <span className={`px-2.5 py-1 rounded-lg text-xs font-medium ${priority.bg} ${priority.color}`}>
                        {req.priority}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-muted text-muted-foreground">
                        {req.category}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground">
                        <Clock className="w-3 h-3" /> {new Date(req.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  </div>

                  {/* Status Update */}
                  {req.status !== "Completed" && req.status !== "Cancelled" && (
                    <div className="flex flex-col gap-2 shrink-0">
                      {req.status === "Submitted" && (
                        <Button
                          size="sm"
                          className="bg-amber-600 text-white rounded-xl hover:bg-amber-700"
                          onClick={() => handleStatusUpdate(req.id, "Acknowledged")}
                        >
                          Acknowledge
                        </Button>
                      )}
                      {(req.status === "Submitted" || req.status === "Acknowledged") && (
                        <Button
                          size="sm"
                          className="bg-primary-700 text-white rounded-xl hover:bg-primary-800"
                          onClick={() => handleStatusUpdate(req.id, "InProgress")}
                        >
                          Start Work
                        </Button>
                      )}
                      {req.status === "InProgress" && (
                        <Button
                          size="sm"
                          className="bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
                          onClick={() => handleStatusUpdate(req.id, "Completed")}
                        >
                          <CheckCircle className="w-3.5 h-3.5 mr-1" /> Complete
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ManagerMaintenancePage;
