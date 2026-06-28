import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { koboToNaira } from "../lib/revenueLedger";

// Headline financial figures for the admin dashboard. Revenue is sourced from
// RevenueLedger — the authoritative, signed-kobo record of what Havyn actually
// earns (rent commission, agency, legal, service, booking commission, late
// penalties, subscriptions, …) net of platform costs. The old version summed
// gross rent payments only, which (a) is GMV, not revenue, and (b) ignored every
// move-in fee and all booking income — which is why the numbers never tallied.
export const getFinancialOverview = async (
  _req: Request,
  res: Response
): Promise<void> => {
  try {
    const now = new Date();
    const twelveMonthsAgo = new Date(now.getFullYear() - 1, now.getMonth(), 1);

    const REVENUE_TYPES = [
      "RevenueRentCommission",
      "RevenueApplicationFee",
      "RevenueLegalFee",
      "RevenueServiceFee",
      "RevenueAgencyFee",
      "RevenueBookingCommission",
      "RevenueLatePenalty",
      "RevenueListingPromotion",
      "RevenueSubscription",
    ] as const;

    const [
      ledgerByType,
      outstandingBalance,
      payoutsByStatus,
      escrowBalance,
      monthlyLedger,
    ] = await Promise.all([
      // All-time totals per ledger entry type (revenue + cost + adjustment).
      prisma.revenueLedger.groupBy({
        by: ["type"],
        _sum: { amountKobo: true },
      }),

      prisma.payment.aggregate({
        where: { paymentStatus: { in: ["Pending", "Overdue"] } },
        _sum: { amountDue: true },
      }),

      prisma.payout.groupBy({
        by: ["status"],
        _sum: { amount: true },
        _count: true,
      }),

      prisma.escrowHold.aggregate({
        where: { status: "Held" },
        _sum: { amount: true },
      }),

      // Bounded window for the monthly chart — revenue entries only.
      prisma.revenueLedger.findMany({
        where: {
          type: { in: REVENUE_TYPES as unknown as any },
          eventTime: { gte: twelveMonthsAgo },
        },
        select: { amountKobo: true, eventTime: true },
      }),
    ]);

    // Fold the per-type ledger totals into gross revenue, costs, adjustments,
    // and a per-source breakdown (naira).
    let grossRevenueKobo = 0n;
    let costKobo = 0n; // stored negative
    let adjustmentKobo = 0n;
    const revenueByType: Record<string, number> = {};
    for (const g of ledgerByType) {
      const sum = g._sum.amountKobo ?? 0n;
      if (g.type.startsWith("Revenue")) {
        grossRevenueKobo += sum;
        revenueByType[g.type] = koboToNaira(sum);
      } else if (g.type.startsWith("Cost")) {
        costKobo += sum;
      } else {
        adjustmentKobo += sum;
      }
    }
    const netRevenueKobo = grossRevenueKobo + costKobo + adjustmentKobo;

    const monthlyMap: Record<string, number> = {};
    for (const r of monthlyLedger) {
      const key = `${r.eventTime.getFullYear()}-${String(r.eventTime.getMonth() + 1).padStart(2, "0")}`;
      monthlyMap[key] = (monthlyMap[key] || 0) + koboToNaira(r.amountKobo);
    }

    const monthlyData = Object.entries(monthlyMap)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({ month, amount }));

    const statusSummary: Record<string, { amount: number; count: number }> = {};
    for (const g of payoutsByStatus) {
      statusSummary[g.status] = {
        amount: g._sum.amount || 0,
        count: g._count,
      };
    }

    res.json({
      // Havyn's earnings (from the ledger), not gross tenant payments.
      grossRevenue: koboToNaira(grossRevenueKobo),
      netRevenue: koboToNaira(netRevenueKobo),
      platformCosts: koboToNaira(costKobo < 0n ? -costKobo : costKobo),
      revenueByType,
      outstandingBalance: outstandingBalance._sum.amountDue || 0,
      escrowBalance: escrowBalance._sum.amount || 0,
      payoutsByStatus: statusSummary,
      monthlyRevenue: monthlyData,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getAdminEscrowHolds = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { status, page = "1", limit = "20" } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const where: any = {};
    if (status && status !== "all") where.status = status;

    const [holds, total] = await Promise.all([
      prisma.escrowHold.findMany({
        where,
        include: {
          lease: {
            include: {
              property: { select: { id: true, name: true } },
              tenant: { select: { cognitoId: true, name: true, email: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: Number(limit),
      }),
      prisma.escrowHold.count({ where }),
    ]);

    res.json({
      holds,
      pagination: {
        total,
        page: Number(page),
        totalPages: Math.ceil(total / Number(limit)),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};

export const getTransactionLog = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { type, page = "1", limit = "30", startDate, endDate } = req.query;
    const skip = (Number(page) - 1) * Number(limit);

    const dateFilter: any = {};
    if (startDate) dateFilter.gte = new Date(startDate as string);
    if (endDate) dateFilter.lte = new Date(endDate as string);
    const hasDateFilter = Object.keys(dateFilter).length > 0;

    const transactions: any[] = [];

    if (!type || type === "payment") {
      const payments = await prisma.payment.findMany({
        where: {
          paymentStatus: "Paid",
          ...(hasDateFilter ? { paymentDate: dateFilter } : {}),
        },
        include: {
          lease: {
            include: {
              property: { select: { name: true } },
              tenant: { select: { name: true } },
            },
          },
        },
        orderBy: { paymentDate: "desc" },
        take: Number(limit) * 2,
      });

      for (const p of payments) {
        transactions.push({
          id: `PAY-${p.id}`,
          type: "payment",
          amount: p.amountPaid,
          date: p.paymentDate,
          status: p.paymentStatus,
          description: `Rent payment — ${p.lease?.property?.name || "N/A"}`,
          tenant: p.lease?.tenant?.name,
          property: p.lease?.property?.name,
        });
      }
    }

    if (!type || type === "payout") {
      const payouts = await prisma.payout.findMany({
        where: {
          ...(hasDateFilter ? { createdAt: dateFilter } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: Number(limit) * 2,
      });

      for (const p of payouts) {
        transactions.push({
          id: `PYT-${p.id}`,
          type: "payout",
          amount: p.amount,
          date: p.createdAt,
          status: p.status,
          description: `${p.feeType} payout to ${p.recipientType}`,
          recipientType: p.recipientType,
          feeType: p.feeType,
        });
      }
    }

    if (!type || type === "escrow") {
      const escrows = await prisma.escrowHold.findMany({
        where: {
          ...(hasDateFilter ? { createdAt: dateFilter } : {}),
        },
        include: {
          lease: {
            include: {
              property: { select: { name: true } },
              tenant: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: Number(limit) * 2,
      });

      for (const e of escrows) {
        transactions.push({
          id: `ESC-${e.id}`,
          type: "escrow",
          amount: e.amount,
          date: e.createdAt,
          status: e.status,
          description: `${e.type} — ${e.lease?.property?.name || "N/A"}`,
          tenant: e.lease?.tenant?.name,
          property: e.lease?.property?.name,
        });
      }
    }

    if (!type || type === "refund") {
      const refunds = await prisma.refund.findMany({
        where: {
          ...(hasDateFilter ? { createdAt: dateFilter } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: Number(limit) * 2,
      });

      for (const r of refunds) {
        transactions.push({
          id: `REF-${r.id}`,
          type: "refund",
          amount: r.amount,
          date: r.createdAt,
          status: r.status,
          description: `Refund — ${r.reason}`,
        });
      }
    }

    transactions.sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      return db - da;
    });

    const paginated = transactions.slice(skip, skip + Number(limit));
    res.json({
      transactions: paginated,
      pagination: {
        total: transactions.length,
        page: Number(page),
        totalPages: Math.ceil(transactions.length / Number(limit)),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
};
