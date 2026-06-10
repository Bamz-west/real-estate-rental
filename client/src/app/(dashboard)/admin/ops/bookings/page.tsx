"use client";

import { useState } from "react";
import { useGetOpsBookingsQuery, useOpsConfirmBookingMutation } from "@/state/api";
import { Button } from "@/components/ui/button";
import { CalendarDays, CheckCircle } from "lucide-react";
import { OpsToolbar, OpsPagination, OpsLoading, OpsEmpty, Badge, statusTone, fmtNaira } from "@/components/ops/primitives";

const STATUS_OPTIONS = [
  { value: "", label: "All statuses" },
  { value: "Pending", label: "Pending" },
  { value: "Confirmed", label: "Confirmed" },
  { value: "CheckedIn", label: "Checked in" },
  { value: "Completed", label: "Completed" },
  { value: "Cancelled", label: "Cancelled" },
];

export default function OpsBookingsPage() {
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const { data, isFetching } = useGetOpsBookingsQuery({ q, status: status || undefined, page, pageSize });
  const [confirmBooking] = useOpsConfirmBookingMutation();

  const onSearch = (v: string) => { setQ(v); setPage(1); };
  const onStatus = (v: string) => { setStatus(v); setPage(1); };

  return (
    <div className="space-y-4">
      <OpsToolbar q={q} onQ={onSearch} status={status} onStatus={onStatus}
        statusOptions={STATUS_OPTIONS} placeholder="Search property or guest…" />

      {isFetching && !data ? (
        <OpsLoading />
      ) : !data || data.data.length === 0 ? (
        <OpsEmpty icon={CalendarDays} label="No bookings match your filters." />
      ) : (
        <div className="space-y-2.5">
          {data.data.map((b: any) => (
            <div key={b.id} className="bg-card rounded-2xl border border-border/50 shadow-sm p-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-medium text-foreground truncate">{b.property?.name}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {b.tenant?.name} · {b.nights} night{b.nights === 1 ? "" : "s"} · {fmtNaira(b.totalAmount)}
                  {b.paidAt ? " · Paid" : " · Unpaid"}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge tone={statusTone(b.status)}>{b.status}</Badge>
                {b.status === "Pending" && b.paidAt && (
                  <Button onClick={() => confirmBooking(b.id)} className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 h-9">
                    <CheckCircle className="w-4 h-4 mr-1.5" /> Confirm
                  </Button>
                )}
              </div>
            </div>
          ))}
          <OpsPagination page={page} pageSize={pageSize} total={data.total} onPage={setPage} />
        </div>
      )}
    </div>
  );
}
