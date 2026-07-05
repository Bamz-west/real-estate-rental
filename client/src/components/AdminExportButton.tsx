"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { downloadWithAuth } from "@/lib/utils";

// ─── ADMIN CSV EXPORT BUTTON ────────────────────────────────
// One-click download of a compliance CSV from the server's export endpoints
// (/admin/financial/*/export, /admin/audit-log/export, …). Optionally shows a
// date-range picker so accountants can pull a bounded window instead of the
// full table. The server signs each file (X-Export-Signature) and records the
// export itself in the audit log.

interface Props {
  /** Server path, e.g. "admin/financial/payouts/export" (no leading slash). */
  endpoint: string;
  /** Download filename, e.g. "havyn-payouts.csv". */
  filename: string;
  /** Button label; defaults to "Export CSV". */
  label?: string;
  /** Show from/to date inputs that map to ?startDate=&endDate= (or ?from=&to=). */
  withDateRange?: boolean;
  /** Query param names for the range — the audit endpoint uses from/to. */
  rangeParams?: { start: string; end: string };
}

const AdminExportButton = ({
  endpoint,
  filename,
  label = "Export CSV",
  withDateRange = false,
  rangeParams = { start: "startDate", end: "endDate" },
}: Props) => {
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const handleDownload = async () => {
    setBusy(true);
    try {
      const base = process.env.NEXT_PUBLIC_API_BASE_URL;
      const params = new URLSearchParams();
      if (withDateRange && from) params.set(rangeParams.start, from);
      if (withDateRange && to) params.set(rangeParams.end, to);
      const qs = params.toString();
      // The endpoint may already carry fixed params (e.g. ?format=csv).
      const sep = endpoint.includes("?") ? "&" : "?";
      await downloadWithAuth(`${base}/${endpoint}${qs ? `${sep}${qs}` : ""}`, filename);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {withDateRange && (
        <>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            aria-label="Export from date"
            className="px-2 py-1.5 text-xs rounded-lg border border-border/50 bg-background text-foreground"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            aria-label="Export to date"
            className="px-2 py-1.5 text-xs rounded-lg border border-border/50 bg-background text-foreground"
          />
        </>
      )}
      <button
        onClick={handleDownload}
        disabled={busy}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-border/50 bg-card hover:bg-muted/60 text-foreground transition-colors disabled:opacity-60"
      >
        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
        {label}
      </button>
    </div>
  );
};

export default AdminExportButton;
