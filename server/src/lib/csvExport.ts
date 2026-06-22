import crypto from "crypto";
import { Response } from "express";

// ─── CSV EXPORT HELPERS (compliance) ─────────────────────────
// Shared utilities so every downloadable trail (financial, audit, support)
// produces consistent, spreadsheet-safe CSV and — where required — a tamper-
// evident HMAC signature an external auditor can verify.

export type CsvCell = string | number | bigint | boolean | Date | null | undefined;

/**
 * Escape a single CSV cell. Wraps in quotes when the value contains a comma,
 * quote, or newline; doubles embedded quotes. Dates are ISO-8601. Also guards
 * against CSV formula injection: a leading =,+,-,@ is prefixed with a single
 * quote so spreadsheet apps don't execute it.
 */
export function escapeCsvCell(value: CsvCell): string {
  if (value === null || value === undefined) return "";
  let s: string;
  if (value instanceof Date) s = value.toISOString();
  else if (typeof value === "boolean") s = value ? "1" : "0";
  else s = String(value);

  // Formula-injection guard.
  if (/^[=+\-@]/.test(s)) s = `'${s}`;

  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Build a CSV string from a header row and data rows. */
export function toCsv(headers: string[], rows: CsvCell[][]): string {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return lines.join("\n");
}

/**
 * Compute a hex HMAC-SHA512 of `body` using EXPORT_SIGNING_SECRET (falls back
 * to AUDIT_EXPORT_SIGNING_SECRET). Returns null when no secret is configured so
 * callers can decide whether a signature is mandatory for that export.
 */
export function signExport(body: string): string | null {
  const secret =
    process.env.EXPORT_SIGNING_SECRET || process.env.AUDIT_EXPORT_SIGNING_SECRET;
  if (!secret) return null;
  return crypto.createHmac("sha512", secret).update(body).digest("hex");
}

/**
 * Stream a CSV download. Sets content-type/disposition and, when a signing
 * secret is configured, an X-Export-Signature header over the exact bytes sent.
 */
export function sendCsv(res: Response, filename: string, csv: string): void {
  const signature = signExport(csv);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  if (signature) res.setHeader("X-Export-Signature", signature);
  res.send(csv);
}

/** Format `YYYY-MM-DD` for filenames. */
export function dateStamp(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}
