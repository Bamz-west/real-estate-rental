"use client";

// Shared building blocks for the Havyn Ops Console. Keeping search, pagination,
// status badges and empty/loading states in one place keeps the queue pages thin
// and consistent across applications / leases / maintenance / bookings.

import { ChevronLeft, ChevronRight, Search, Loader2, Inbox, Clock, X, Loader } from "lucide-react";
import { ReactNode } from "react";
import { NAVBAR_HEIGHT } from "@/lib/constants";

export const fmtNaira = (n: number) => "₦" + Math.round(n || 0).toLocaleString();

// ─── QUEUE AGING ────────────────────────────────────────────
// Turns a "waiting since" timestamp into an at-a-glance SLA badge. Green under
// the warn threshold, amber past it, rose past the breach threshold. Used on
// application / countersign / maintenance rows so nothing quietly ages out.
export function agingInfo(
  since: string | Date | null | undefined,
  warnH = 24,
  breachH = 72
): { label: string; tone: "green" | "amber" | "rose" } | null {
  if (!since) return null;
  const ms = Date.now() - new Date(since).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const h = ms / 3_600_000;
  const label =
    h < 1 ? "just now" : h < 24 ? `${Math.floor(h)}h waiting` : `${Math.floor(h / 24)}d waiting`;
  const tone = h >= breachH ? "rose" : h >= warnH ? "amber" : "green";
  return { label, tone };
}

export function AgingBadge({
  since,
  warnH = 24,
  breachH = 72,
}: {
  since: string | Date | null | undefined;
  warnH?: number;
  breachH?: number;
}) {
  const info = agingInfo(since, warnH, breachH);
  if (!info) return null;
  const cls =
    info.tone === "rose"
      ? "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
      : info.tone === "amber"
      ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
      : "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300";
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${cls}`}>
      <Clock className="w-3 h-3" /> {info.label}
    </span>
  );
}

// ─── BULK ACTION BAR ────────────────────────────────────────
// Sticky bar that appears when rows are selected. Shows the count, a clear
// button, and the caller's action button(s).
export function OpsBulkBar({
  count,
  onClear,
  busy,
  children,
}: {
  count: number;
  onClear: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <div
      // Stick just below the ops layout's sticky header (navbar + title + tabs).
      style={{ top: NAVBAR_HEIGHT + 108 }}
      className="sticky z-20 flex flex-wrap items-center gap-3 rounded-xl border border-primary-200 dark:border-primary-900/60 bg-primary-50/90 dark:bg-primary-950/40 backdrop-blur px-4 py-2.5 shadow-sm"
    >
      <button
        onClick={onClear}
        className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 dark:text-primary-300 hover:underline"
      >
        <X className="w-3.5 h-3.5" /> Clear
      </button>
      <span className="text-sm font-semibold text-foreground">
        {count} selected
      </span>
      {busy && <Loader className="w-4 h-4 animate-spin text-primary-700" />}
      <div className="ml-auto flex items-center gap-2">{children}</div>
    </div>
  );
}

/** Accessible checkbox for selecting a row in a bulk-enabled list. */
export function OpsCheckbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
}) {
  return (
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      aria-label={label ?? "Select row"}
      onClick={(e) => e.stopPropagation()}
      className="w-4 h-4 rounded border-border/70 text-primary-600 focus:ring-primary-500/40 cursor-pointer"
    />
  );
}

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
