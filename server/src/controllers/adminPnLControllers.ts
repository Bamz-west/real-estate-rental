import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { LedgerEntryType, Prisma } from "@prisma/client";
import { koboToNaira } from "../lib/revenueLedger";

// ─── ADMIN P&L DASHBOARD ─────────────────────────────────────
// Single endpoint that powers the financial dashboard. Reads exclusively from
// RevenueLedger (signed kobo) so reported numbers don't shift when source
// Payment/Refund/Payout records edit. See server/src/lib/revenueLedger.ts.
//
// All amounts in the response are in naira (number) for frontend ergonomics;
// the ledger itself stores signed kobo as BigInt.

type Bucket = "day" | "week" | "month";

function classifyType(t: LedgerEntryType): "revenue" | "cost" | "adjustment" {
  if (t.startsWith("Revenue")) return "revenue";
  if (t.startsWith("Cost")) return "cost";
  return "adjustment";
}

function parseDate(input: unknown, fallback: Date): Date {
  if (typeof input !== "string") return fallback;
  const d = new Date(input);
  return isNaN(d.getTime()) ? fallback : d;
}

function parseBucket(input: unknown): Bucket {
  if (input === "day" || input === "week") return input;
  return "month";
}

function bucketKey(d: Date, bucket: Bucket): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  if (bucket === "day") return `${y}-${m}-${day}`;
  if (bucket === "month") return `${y}-${m}`;
  // ISO week
  const tmp = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate()));
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

// GET /admin/financial/pnl
// Query: startDate, endDate, groupBy (day|week|month), propertyId, counterpartyId
//
// Response:
//   totals:        { revenue, cost, adjustment, net } in naira
//   byType:        per-LedgerEntryType breakdown (naira + count)
//   series:        time-bucketed { period, revenue, cost, adjustment, net }
//   topProperties: properties ranked by net contribution (limit 10)
export async function getPnL(req: Request, res: Response): Promise<void> {
  try {
    const now = new Date();
    const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));

    const startDate = parseDate(req.query.startDate, yearStart);
    const endDate = parseDate(req.query.endDate, now);
    const groupBy = parseBucket(req.query.groupBy);
    const propertyId = req.query.propertyId ? Number(req.query.propertyId) : undefined;
    const counterpartyId =
      typeof req.query.counterpartyId === "string" ? req.query.counterpartyId : undefined;

    if (propertyId !== undefined && Number.isNaN(propertyId)) {
      res.status(400).json({ message: "propertyId must be a number" });
      return;
    }
    if (endDate.getTime() < startDate.getTime()) {
      res.status(400).json({ message: "endDate must be ≥ startDate" });
      return;
    }

    const where: Prisma.RevenueLedgerWhereInput = {
      eventTime: { gte: startDate, lte: endDate },
      ...(propertyId !== undefined ? { propertyId } : {}),
      ...(counterpartyId ? { counterpartyId } : {}),
    };

    // 1) Pull all matching rows. Aggregating client-side because we need to
    // bucket by period AND classify by Revenue/Cost/Adjustment in one pass —
    // Prisma's groupBy can't do both in a single query.
    const rows = await prisma.revenueLedger.findMany({
      where,
      select: {
        type: true,
        amountKobo: true,
        eventTime: true,
        propertyId: true,
      },
    });

    // 2) Totals + byType + series accumulators
    let totalRevenueKobo = 0n;
    let totalCostKobo = 0n; // stored as positive for display; raw sum is negative
    let totalAdjustmentKobo = 0n;

    const byType = new Map<LedgerEntryType, { kobo: bigint; count: number }>();
    const series = new Map<
      string,
      { revenueKobo: bigint; costKobo: bigint; adjustmentKobo: bigint }
    >();
    const propertyAgg = new Map<number, bigint>();

    for (const row of rows) {
      const cls = classifyType(row.type);
      const key = bucketKey(row.eventTime, groupBy);

      if (!byType.has(row.type)) byType.set(row.type, { kobo: 0n, count: 0 });
      const tEntry = byType.get(row.type)!;
      tEntry.kobo += row.amountKobo;
      tEntry.count += 1;

      if (!series.has(key)) {
        series.set(key, { revenueKobo: 0n, costKobo: 0n, adjustmentKobo: 0n });
      }
      const sEntry = series.get(key)!;

      if (cls === "revenue") {
        totalRevenueKobo += row.amountKobo;
        sEntry.revenueKobo += row.amountKobo;
      } else if (cls === "cost") {
        // Cost entries are stored negative; keep them negative through totals
        // so the net math is just a sum.
        totalCostKobo += row.amountKobo;
        sEntry.costKobo += row.amountKobo;
      } else {
        totalAdjustmentKobo += row.amountKobo;
        sEntry.adjustmentKobo += row.amountKobo;
      }

      if (row.propertyId != null) {
        propertyAgg.set(
          row.propertyId,
          (propertyAgg.get(row.propertyId) ?? 0n) + row.amountKobo
        );
      }
    }

    const netKobo = totalRevenueKobo + totalCostKobo + totalAdjustmentKobo;

    // 3) Resolve top property names. Rank by absolute net contribution so big
    // refund-driven losses surface alongside winners.
    const topPropertyIds = [...propertyAgg.entries()]
      .sort((a, b) => {
        const aAbs = a[1] < 0n ? -a[1] : a[1];
        const bAbs = b[1] < 0n ? -b[1] : b[1];
        return bAbs > aAbs ? 1 : bAbs < aAbs ? -1 : 0;
      })
      .slice(0, 10)
      .map(([id]) => id);

    const propertyNames = topPropertyIds.length
      ? await prisma.property.findMany({
          where: { id: { in: topPropertyIds } },
          select: { id: true, name: true },
        })
      : [];
    const nameById = new Map(propertyNames.map((p) => [p.id, p.name]));

    const topProperties = topPropertyIds.map((id) => {
      const kobo = propertyAgg.get(id)!;
      return {
        propertyId: id,
        propertyName: nameById.get(id) ?? `Property #${id}`,
        netNaira: koboToNaira(kobo),
      };
    });

    // 4) Sort series chronologically by key (yyyy-mm-dd / yyyy-Www / yyyy-mm).
    const sortedSeries = [...series.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, v]) => ({
        period,
        revenueNaira: koboToNaira(v.revenueKobo),
        costNaira: koboToNaira(v.costKobo),
        adjustmentNaira: koboToNaira(v.adjustmentKobo),
        netNaira: koboToNaira(v.revenueKobo + v.costKobo + v.adjustmentKobo),
      }));

    const byTypeArr = [...byType.entries()]
      .map(([type, v]) => ({
        type,
        class: classifyType(type),
        amountNaira: koboToNaira(v.kobo),
        count: v.count,
      }))
      .sort((a, b) => Math.abs(b.amountNaira) - Math.abs(a.amountNaira));

    res.json({
      range: { startDate, endDate, groupBy },
      filters: { propertyId: propertyId ?? null, counterpartyId: counterpartyId ?? null },
      totals: {
        revenueNaira: koboToNaira(totalRevenueKobo),
        costNaira: koboToNaira(totalCostKobo),
        adjustmentNaira: koboToNaira(totalAdjustmentKobo),
        netNaira: koboToNaira(netKobo),
        entryCount: rows.length,
      },
      byType: byTypeArr,
      series: sortedSeries,
      topProperties,
    });
  } catch (err: any) {
    console.error("[admin-pnl] error:", err);
    res.status(500).json({ message: `Error computing P&L: ${err?.message ?? err}` });
  }
}

// GET /admin/financial/pnl/export
// Same filters as getPnL. Streams a CSV of every ledger row in the window for
// auditor / accountant download. One row per ledger entry, signed naira.
export async function exportPnLCsv(req: Request, res: Response): Promise<void> {
  try {
    const now = new Date();
    const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    const startDate = parseDate(req.query.startDate, yearStart);
    const endDate = parseDate(req.query.endDate, now);
    const propertyId = req.query.propertyId ? Number(req.query.propertyId) : undefined;
    const counterpartyId =
      typeof req.query.counterpartyId === "string" ? req.query.counterpartyId : undefined;

    const where: Prisma.RevenueLedgerWhereInput = {
      eventTime: { gte: startDate, lte: endDate },
      ...(propertyId !== undefined ? { propertyId } : {}),
      ...(counterpartyId ? { counterpartyId } : {}),
    };

    const rows = await prisma.revenueLedger.findMany({
      where,
      orderBy: { eventTime: "asc" },
    });

    const header = [
      "id",
      "eventTime",
      "type",
      "class",
      "amountNaira",
      "currency",
      "paymentId",
      "payoutId",
      "refundId",
      "bookingId",
      "leaseId",
      "propertyId",
      "counterpartyType",
      "counterpartyId",
      "paystackReference",
      "settled",
    ];
    const lines: string[] = [header.join(",")];
    for (const r of rows) {
      lines.push(
        [
          r.id.toString(),
          r.eventTime.toISOString(),
          r.type,
          classifyType(r.type),
          koboToNaira(r.amountKobo).toString(),
          r.currency,
          r.paymentId ?? "",
          r.payoutId ?? "",
          r.refundId ?? "",
          r.bookingId ?? "",
          r.leaseId ?? "",
          r.propertyId ?? "",
          r.counterpartyType ?? "",
          r.counterpartyId ?? "",
          r.paystackReference ?? "",
          r.settled ? "1" : "0",
        ]
          .map((v) => {
            const s = String(v);
            return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          })
          .join(",")
      );
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="havyn-pnl-${startDate.toISOString().slice(0, 10)}_${endDate
        .toISOString()
        .slice(0, 10)}.csv"`
    );
    res.send(lines.join("\n"));
  } catch (err: any) {
    console.error("[admin-pnl] export error:", err);
    res.status(500).json({ message: `Error exporting P&L: ${err?.message ?? err}` });
  }
}
