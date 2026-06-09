"use client";

// Shared building blocks for the Havyn Ops Console. Keeping search, pagination,
// status badges and empty/loading states in one place keeps the queue pages thin
// and consistent across applications / leases / maintenance / bookings.

import { ChevronLeft, ChevronRight, Search, Loader2, Inbox } from "lucide-react";
import { ReactNode } from "react";

export const fmtNaira = (n: number) => "₦" + Math.round(n || 0).toLocaleString();

/** Debounce-free search box + optional status filter for a queue page. */
export function OpsToolbar({
  q,
  onQ,
  status,
  onStatus,
  statusOptions,
  placeholder = "Search…",
  right,
}: {
  q: string;
  onQ: (v: string) => void;
  status?: string;
  onStatus?: (v: string) => void;
  statusOptions?: { value: string; label: string }[];
  placeholder?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="relative flex-1 min-w-0">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => onQ(e.target.value)}
          placeholder={placeholder}
          className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-border/60 bg-background focus:outline-none focus:ring-2 focus:ring-primary-500/30"
        />
      </div>
      {statusOptions && onStatus && (
        <select
          value={status ?? ""}
          onChange={(e) => onStatus(e.target.value)}
          className="text-sm rounded-xl border border-border/60 bg-background px-3 py-2.5 min-w-[150px]"
        >
          {statusOptions.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      )}
      {right}
    </div>
  );
}

/** Page-based pager driven by total/pageSize. */
export function OpsPagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex items-center justify-between pt-1">
      <p className="text-xs text-muted-foreground">
        {total === 0 ? "No results" : `${from}–${to} of ${total.toLocaleString()}`}
      </p>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          className="p-2 rounded-lg border border-border/60 disabled:opacity-40 hover:bg-accent transition-colors"
          aria-label="Previous page"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <span className="text-xs text-muted-foreground px-2 tabular-nums">{page} / {pages}</span>
        <button
          onClick={() => onPage(page + 1)}
          disabled={page >= pages}
          className="p-2 rounded-lg border border-border/60 disabled:opacity-40 hover:bg-accent transition-colors"
          aria-label="Next page"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function OpsLoading() {
  return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="w-6 h-6 animate-spin text-primary-700" />
    </div>
  );
}

export function OpsEmpty({ icon: Icon = Inbox, label }: { icon?: any; label: string }) {
  return (
    <div className="bg-card rounded-2xl border border-border/50 p-12 text-center">
      <Icon className="w-10 h-10 text-muted-foreground/60 mx-auto mb-3" />
      <p className="text-muted-foreground text-sm">{label}</p>
    </div>
  );
}

const TONE: Record<string, string> = {
  green: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300",
  amber: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  rose: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300",
  blue: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300",
  violet: "bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300",
  muted: "bg-muted text-muted-foreground",
};

export function Badge({ tone = "muted", children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium ${TONE[tone]}`}>
      {children}
    </span>
  );
}

// Map a status string to a colour tone, shared across leases/maintenance/bookings.
export function statusTone(status: string): keyof typeof TONE {
  switch (status) {
    case "Active":
    case "Confirmed":
    case "Completed":
    case "Approved":
    case "Signed":
      return "green";
    case "TenantSigned":
    case "Pending":
    case "Submitted":
    case "Acknowledged":
      return "amber";
    case "InProgress":
    case "CheckedIn":
      return "blue";
    case "Denied":
    case "Cancelled":
      return "rose";
    default:
      return "muted";
  }
}
