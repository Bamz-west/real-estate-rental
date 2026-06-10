import { prisma } from "./prisma";

// ─── financialActivity ──────────────────────────────────────
// One normalized money timeline per user, unioning the three rails that used
// to be stored (and displayed) separately: application fees (Application),
// move-in invoices (MoveInInvoice), recurring rent (Payment), plus refunds and
// — for owners — payouts. Both tenant "payment history" and manager/landlord
// earnings read from here so nothing (e.g. the application fee) goes missing.

export interface FinancialActivityEntry {
  id: string; // stable unique key, e.g. "appfee-12"
  category: "application_fee" | "move_in" | "rent" | "booking" | "refund" | "payout";
  direction: "in" | "out"; // relative to the viewing user
  title: string;
  propertyName?: string;
  counterparty?: string; // tenant name (owner view)
  amount: number;
  status: string;
  date: string; // ISO
  reference?: string | null;
  // When present, the client can download a receipt at
  // /payments/receipt/:type/:refId
  receipt?: { type: "application-fee" | "move-in" | "rent"; refId: number } | null;
}

function iso(d: Date | null | undefined): string {
  return (d ?? new Date()).toISOString();
}

export async function getTenantFinancialActivity(
  cognitoId: string
): Promise<FinancialActivityEntry[]> {
  const [apps, invoices, payments, refunds] = await Promise.all([
    prisma.application.findMany({
      where: { tenantCognitoId: cognitoId, applicationFeePaid: true },
      select: {
        id: true,
        applicationFeeRef: true,
        applicationDate: true,
        property: { select: { name: true, applicationFee: true } },
        moveInInvoices: { select: { createdAt: true }, take: 1, orderBy: { createdAt: "asc" } },
      },
    }),
    prisma.moveInInvoice.findMany({
      where: { tenantCognitoId: cognitoId },
      select: {
        id: true,
        leaseId: true,
        totalAmount: true,
        status: true,
        paidAt: true,
        createdAt: true,
        paystackReference: true,
        application: { select: { property: { select: { name: true } } } },
        lease: { select: { property: { select: { name: true } } } },
      },
    }),
    prisma.payment.findMany({
      where: { lease: { tenantCognitoId: cognitoId } },
      select: {
        id: true,
        leaseId: true,
        amountDue: true,
        amountPaid: true,
        paymentStatus: true,
        paymentDate: true,
        dueDate: true,
        reference: true,
        lease: { select: { property: { select: { name: true } } } },
      },
      orderBy: { dueDate: "asc" },
    }),
    prisma.refund.findMany({
      where: { tenantCognitoId: cognitoId },
      select: { id: true, amount: true, status: true, createdAt: true, reason: true },
    }),
  ]);

  const bookings = await prisma.booking.findMany({
    where: { tenantCognitoId: cognitoId, paidAt: { not: null } },
    select: {
      id: true,
      totalAmount: true,
      status: true,
      paidAt: true,
      paymentReference: true,
      property: { select: { name: true } },
    },
  });

  // The earliest Paid payment of each lease that has a Paid move-in invoice is
  // already represented by that move-in entry — skip it to avoid double counting.
  const leasesWithPaidMoveIn = new Set(
    invoices.filter((i) => i.status === "Paid" && i.leaseId).map((i) => i.leaseId)
  );
  const firstPaymentIdByLease = new Map<number, number>();
  for (const p of payments) {
    if (!firstPaymentIdByLease.has(p.leaseId)) firstPaymentIdByLease.set(p.leaseId, p.id);
  }

  const entries: FinancialActivityEntry[] = [];

  for (const a of apps) {
    entries.push({
      id: `appfee-${a.id}`,
      category: "application_fee",
      direction: "out",
      title: "Application Fee",
      propertyName: a.property.name,
      amount: a.property.applicationFee,
      status: "Paid",
      date: iso(a.moveInInvoices[0]?.createdAt ?? a.applicationDate),
      reference: a.applicationFeeRef,
      receipt: { type: "application-fee", refId: a.id },
    });
  }

  for (const inv of invoices) {
    entries.push({
      id: `movein-${inv.id}`,
      category: "move_in",
      direction: "out",
      title: "Move-In Payment",
      propertyName: inv.application?.property.name ?? inv.lease?.property.name,
      amount: inv.totalAmount,
      status: inv.status,
      date: iso(inv.paidAt ?? inv.createdAt),
      reference: inv.paystackReference,
      receipt: inv.status === "Paid" ? { type: "move-in", refId: inv.id } : null,
    });
  }

  for (const p of payments) {
    const isFirstOfMoveInLease =
      leasesWithPaidMoveIn.has(p.leaseId) && firstPaymentIdByLease.get(p.leaseId) === p.id;
    if (isFirstOfMoveInLease) continue; // represented by the move-in entry
    entries.push({
      id: `rent-${p.id}`,
      category: "rent",
      direction: "out",
      title: "Rent Payment",
      propertyName: p.lease.property.name,
      amount: p.paymentStatus === "Paid" ? p.amountPaid : p.amountDue,
      status: p.paymentStatus,
      date: iso(p.paymentDate ?? p.dueDate),
      reference: p.reference,
      receipt: p.paymentStatus === "Paid" ? { type: "rent", refId: p.id } : null,
    });
  }

  for (const b of bookings) {
    entries.push({
      id: `booking-${b.id}`,
      category: "booking",
      direction: "out",
      title: "Shortlet Booking",
      propertyName: b.property.name,
      amount: b.totalAmount,
      status: b.status,
      date: iso(b.paidAt),
      reference: b.paymentReference,
    });
  }

  for (const r of refunds) {
    entries.push({
      id: `refund-${r.id}`,
      category: "refund",
      direction: "in",
      title: "Refund",
      amount: r.amount,
      status: r.status,
      date: iso(r.createdAt),
      reference: null,
    });
  }

  return entries.sort((a, b) => b.date.localeCompare(a.date));
}

export async function getOwnerFinancialActivity(
  cognitoId: string,
  role: "manager" | "landlord" | "admin"
): Promise<FinancialActivityEntry[]> {
  const propertyFilter =
    role === "admin"
      ? {}
      : role === "landlord"
      ? { landlordCognitoId: cognitoId }
      : { managerCognitoId: cognitoId };

  const [invoices, payments, payouts] = await Promise.all([
    prisma.moveInInvoice.findMany({
      where: {
        OR: [
          { application: { property: propertyFilter } },
          { lease: { property: propertyFilter } },
        ],
      },
      select: {
        id: true,
        totalAmount: true,
        status: true,
        paidAt: true,
        createdAt: true,
        paystackReference: true,
        tenantCognitoId: true,
        application: { select: { property: { select: { name: true } }, name: true } },
        lease: { select: { property: { select: { name: true } }, tenant: { select: { name: true } } } },
      },
    }),
    prisma.payment.findMany({
      where: { lease: { property: propertyFilter } },
      select: {
        id: true,
        amountDue: true,
        amountPaid: true,
        paymentStatus: true,
        paymentDate: true,
        dueDate: true,
        reference: true,
        lease: { select: { property: { select: { name: true } }, tenant: { select: { name: true } } } },
      },
      orderBy: { dueDate: "desc" },
    }),
    prisma.payout.findMany({
      where: { recipientCognitoId: cognitoId },
      select: {
        id: true,
        amount: true,
        feeType: true,
        status: true,
        createdAt: true,
        paystackTransferRef: true,
      },
    }),
  ]);

  const bookings = await prisma.booking.findMany({
    where: { property: propertyFilter, paidAt: { not: null } },
    select: {
      id: true,
      totalAmount: true,
      status: true,
      paidAt: true,
      paymentReference: true,
      property: { select: { name: true } },
      tenant: { select: { name: true } },
    },
  });

  const entries: FinancialActivityEntry[] = [];

  for (const b of bookings) {
    entries.push({
      id: `booking-${b.id}`,
      category: "booking",
      direction: "in",
      title: "Shortlet Booking",
      propertyName: b.property.name,
      counterparty: b.tenant.name,
      amount: b.totalAmount,
      status: b.status,
      date: iso(b.paidAt),
      reference: b.paymentReference,
    });
  }

  for (const inv of invoices) {
    entries.push({
      id: `movein-${inv.id}`,
      category: "move_in",
      direction: "in",
      title: "Move-In Payment",
      propertyName: inv.application?.property.name ?? inv.lease?.property.name,
      counterparty: inv.lease?.tenant.name ?? inv.application?.name,
      amount: inv.totalAmount,
      status: inv.status,
      date: iso(inv.paidAt ?? inv.createdAt),
      reference: inv.paystackReference,
    });
  }

  for (const p of payments) {
    entries.push({
      id: `rent-${p.id}`,
      category: "rent",
      direction: "in",
      title: "Rent Payment",
      propertyName: p.lease.property.name,
      counterparty: p.lease.tenant.name,
      amount: p.paymentStatus === "Paid" ? p.amountPaid : p.amountDue,
      status: p.paymentStatus,
      date: iso(p.paymentDate ?? p.dueDate),
      reference: p.reference,
    });
  }

  for (const po of payouts) {
    entries.push({
      id: `payout-${po.id}`,
      category: "payout",
      direction: "in",
      title: `Payout (${po.feeType})`,
      amount: po.amount,
      status: po.status,
      date: iso(po.createdAt),
      reference: po.paystackTransferRef,
    });
  }

  return entries.sort((a, b) => b.date.localeCompare(a.date));
}
