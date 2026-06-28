import { prisma } from "./prisma";
import { tripleNotify } from "./notifications";
import {
  sendMoveInInvoiceNotification,
  sendAppFeePaidManagerNotification,
  sendMoveInPaymentReceipt,
  sendLeaseReadyForSigningNotification,
  sendDepositHeldNotification,
  sendLeaseCreatedNotification,
} from "./email";
import { createPayoutsForMoveInPayment } from "./payoutService";
import { getLawyerStampUrl } from "./platformSettings";
import {
  buildRentSchedule,
  computeLeaseDates,
  monthlyRentForProperty,
} from "./rentPeriod";
import { recordApplicationFee, safeRecordRevenue, nairaToKobo } from "./revenueLedger";
import { resolveLeaseClauses } from "./leaseClauses";
import { Prisma } from "@prisma/client";
import { VERIFICATION_FEE_NAIRA, legalFeeForProperty, havynAgencyFee, independentAgencyFee } from "./fees";
import { isHavynAgent } from "./havynAgent";
import { getLandlordAgencyDiscount } from "./landlordPerks";

/**
 * Handle successful application fee payment.
 * Called by both verifyApplicationFee (redirect) and paystackWebhook.
 * Idempotent — returns early if already processed.
 */
export async function handleAppFeeSuccess(applicationId: number): Promise<{
  invoiceId: number;
  alreadyProcessed: boolean;
}> {
  const application = await prisma.application.findUnique({
    where: { id: applicationId },
    include: {
      property: { include: { manager: true } },
      tenant: true,
    },
  });

  if (!application) throw new Error("Application not found");
  if (application.applicationFeePaid) {
    const existingInvoice = await prisma.moveInInvoice.findFirst({
      where: { applicationId },
    });
    return { invoiceId: existingInvoice?.id ?? 0, alreadyProcessed: true };
  }

  const unitsLeased = application.unitsRequested || 1;
  // Bill the FIRST scheduled period, capped to the agreed lease term. The same
  // schedule is regenerated verbatim when the lease is created on payment, so
  // this invoice line always equals the lease's first payment. See rentPeriod.ts.
  const { startDate: leaseStart, endDate: leaseEnd } = computeLeaseDates(
    application.moveInDate,
    application.preferredLeaseTerm
  );
  const rentAmount = buildRentSchedule(
    application.property,
    leaseStart,
    leaseEnd,
    unitsLeased
  )[0]?.amount ?? 0;
  // For Havyn-managed properties the agency fee is Havyn's standard rate (10% of
  // annual rent) minus the landlord's premium-tier discount. Independent-agent
  // listings keep the agent-set fee.
  const agencyFee = isHavynAgent(application.property.managerCognitoId)
    ? havynAgencyFee(
        application.property,
        await getLandlordAgencyDiscount(application.property.landlordCognitoId),
        unitsLeased
      )
    : independentAgencyFee(application.property, application.property.agencyFeePct, unitsLeased);
  // Legal fee = 10% of annual rent (computed live so legacy rows are correct).
  const legalFee = legalFeeForProperty(application.property, unitsLeased);
  const serviceFee = application.property.serviceFee ?? null;
  const securityDeposit = application.property.securityDeposit
    ? application.property.securityDeposit * unitsLeased
    : null;
  const totalAmount =
    rentAmount +
    (agencyFee ?? 0) +
    (legalFee ?? 0) +
    (serviceFee ?? 0) +
    (securityDeposit ?? 0);

  const invoice = await prisma.$transaction(async (tx) => {
    await tx.application.update({
      where: { id: applicationId },
      data: { applicationFeePaid: true },
    });

    return tx.moveInInvoice.create({
      data: {
        applicationId,
        tenantCognitoId: application.tenantCognitoId,
        rentAmount,
        agencyFee,
        legalFee,
        serviceFee,
        securityDeposit,
        totalAmount,
      },
    });
  });

  // Crystallize the verification fee (flat, 100% Havyn revenue) to the P&L ledger.
  await recordApplicationFee({
    feeNaira: VERIFICATION_FEE_NAIRA,
    propertyId: application.propertyId,
    paystackReference: application.applicationFeeRef ?? undefined,
  });

  // Triple-notify tenant: move-in invoice generated
  await tripleNotify({
    userCognitoId: application.tenantCognitoId,
    userType: "tenant",
    type: "MoveInInvoiceGenerated",
    title: "Move-In Invoice Ready",
    message: `Your move-in invoice for "${application.property.name}" is ready. Total: ₦${totalAmount.toLocaleString()}.`,
    metadata: { invoiceId: invoice.id, propertyName: application.property.name, totalAmount },
    socketEvent: "move_in_invoice_generated",
    socketData: { invoiceId: invoice.id, propertyName: application.property.name, totalAmount },
    emailFn: () =>
      sendMoveInInvoiceNotification({
        tenantEmail: application.tenant.email,
        tenantName: application.tenant.name,
        propertyName: application.property.name,
        rentAmount,
        agencyFee,
        legalFee,
        serviceFee,
        securityDeposit,
        totalAmount,
      }),
  });

  // Triple-notify manager: app fee paid
  if (application.property.manager) {
    await tripleNotify({
      userCognitoId: application.property.managerCognitoId,
      userType: "manager",
      type: "ApplicationUpdate",
      title: "Application Fee Paid",
      message: `${application.tenant.name} has paid the application fee for "${application.property.name}".`,
      metadata: { applicationId, propertyName: application.property.name, tenantName: application.tenant.name },
      socketEvent: "application_fee_paid",
      socketData: { applicationId, propertyName: application.property.name, tenantName: application.tenant.name },
      emailFn: () =>
        sendAppFeePaidManagerNotification({
          managerEmail: application.property.manager!.email,
          managerName: application.property.manager!.name,
          tenantName: application.tenant.name,
          propertyName: application.property.name,
        }),
    });
  }

  return { invoiceId: invoice.id, alreadyProcessed: false };
}

/**
 * Handle a paid RENEWAL invoice (lease already exists). Marks the invoice paid,
 * settles the first scheduled rent period, and crystallizes the reduced renewal
 * agency fee to the P&L ledger. The renewed lease stays Pending for signing —
 * same as a first-let. Idempotent.
 */
export async function handleRenewalInvoicePaid(invoiceId: number): Promise<{
  leaseId: number;
  alreadyProcessed: boolean;
}> {
  const invoice = await prisma.moveInInvoice.findUnique({
    where: { id: invoiceId },
    include: { lease: { include: { property: true, tenant: true } } },
  });
  if (!invoice) throw new Error("Invoice not found");
  if (!invoice.lease) throw new Error("Renewal invoice has no linked lease");
  if (invoice.status === "Paid") {
    return { leaseId: invoice.leaseId ?? 0, alreadyProcessed: true };
  }

  const lease = invoice.lease;

  await prisma.$transaction(async (tx) => {
    await tx.moveInInvoice.update({
      where: { id: invoiceId },
      data: { status: "Paid", paidAt: new Date() },
    });

    // The first scheduled rent period was billed on the renewal invoice — mark
    // it paid so the schedule reflects what was collected.
    if (invoice.rentAmount > 0) {
      const firstPayment = await tx.payment.findFirst({
        where: { leaseId: lease.id },
        orderBy: { dueDate: "asc" },
      });
      if (firstPayment) {
        await tx.payment.update({
          where: { id: firstPayment.id },
          data: {
            amountPaid: firstPayment.amountDue,
            paymentStatus: "Paid",
            paymentDate: new Date(),
          },
        });
      }
    }

    // Carry the occupied units over to the renewed lease so occupancy stays
    // attached to the live lease (otherwise units stay pinned to the expiring
    // one). The predecessor is the same tenant+property lease that was marked
    // renewalStatus="Approved"; the most recent is this renewal's direct parent.
    const priorLease = await tx.lease.findFirst({
      where: {
        propertyId: lease.propertyId,
        tenantCognitoId: lease.tenantCognitoId,
        id: { not: lease.id },
        renewalStatus: "Approved",
      },
      orderBy: { endDate: "desc" },
      select: { id: true },
    });
    if (priorLease) {
      await tx.unit.updateMany({
        where: { currentLeaseId: priorLease.id },
        data: { currentLeaseId: lease.id, status: "Occupied" },
      });
    }
  });

  // Reduced renewal agency fee → Havyn revenue.
  if (invoice.agencyFee && invoice.agencyFee > 0) {
    await safeRecordRevenue({
      type: "RevenueAgencyFee",
      amountKobo: nairaToKobo(invoice.agencyFee),
      leaseId: lease.id,
      propertyId: lease.propertyId,
      counterpartyType: "havyn",
      paystackReference: invoice.paystackReference ?? undefined,
      metadata: { kind: "renewal", invoiceId: invoice.id },
    });
  }

  await tripleNotify({
    userCognitoId: lease.tenantCognitoId,
    userType: "tenant",
    type: "RenewalProcessed",
    title: "Renewal Active",
    message: `Your renewal payment for "${lease.property.name}" is confirmed. Please review and sign your renewed lease.`,
    metadata: { leaseId: lease.id, propertyName: lease.property.name },
    socketEvent: "renewal_processed",
    socketData: { leaseId: lease.id, propertyName: lease.property.name },
    emailFn: () =>
      sendLeaseCreatedNotification({
        tenantEmail: lease.tenant.email,
        tenantName: lease.tenant.name,
        propertyName: lease.property.name,
        startDate: lease.startDate.toLocaleDateString(),
        endDate: lease.endDate.toLocaleDateString(),
        rent: lease.rent,
      }),
  });

  return { leaseId: lease.id, alreadyProcessed: false };
}

/**
 * Handle successful move-in invoice payment.
 * Creates lease, payment schedule, escrow hold.
 * Called by both verifyMoveInPayment (redirect) and paystackWebhook.
 * Idempotent — returns early if already processed.
 */
export async function handleMoveInPaymentSuccess(invoiceId: number): Promise<{
  leaseId: number;
  alreadyProcessed: boolean;
}> {
  // Renewal invoices are linked to an existing lease (not an application) — the
  // lease already exists, so route them to the renewal handler instead of
  // creating a brand-new lease.
  const probe = await prisma.moveInInvoice.findUnique({
    where: { id: invoiceId },
    select: { applicationId: true, leaseId: true },
  });
  if (probe && !probe.applicationId && probe.leaseId) {
    return handleRenewalInvoicePaid(invoiceId);
  }

  const invoice = await prisma.moveInInvoice.findUnique({
    where: { id: invoiceId },
    include: {
      application: {
        include: {
          property: { include: { manager: true } },
          tenant: true,
        },
      },
    },
  });

  if (!invoice) throw new Error("Invoice not found");
  if (invoice.status === "Paid") {
    const application = invoice.application;
    return { leaseId: application?.leaseId ?? 0, alreadyProcessed: true };
  }
  if (!invoice.application) throw new Error("Invoice has no linked application");

  const application = invoice.application;
  const property = application.property;
  const tenant = application.tenant;

  // Lease dates — derived identically to the move-in invoice so the first
  // scheduled payment equals the invoice's rent line.
  const { startDate, endDate } = computeLeaseDates(
    application.moveInDate,
    application.preferredLeaseTerm
  );

  const unitsLeased = application.unitsRequested || 1;
  // Honest monthly rent (annual price ÷ 12 when set), regardless of how the
  // tenant is billed. This is what every dashboard reads as "the rent".
  const monthlyRent = monthlyRentForProperty(property, unitsLeased);

  // Snapshot the platform's current lawyer stamp onto the lease at creation
  // time. Future stamp swaps will not retroactively re-render historical
  // leases — they keep the stamp that was active when they were generated.
  const stampSnapshotUrl = await getLawyerStampUrl();

  const lease = await prisma.$transaction(async (tx) => {
    // Update invoice as paid
    await tx.moveInInvoice.update({
      where: { id: invoiceId },
      data: { status: "Paid", paidAt: new Date() },
    });

    // Create lease
    const newLease = await tx.lease.create({
      data: {
        startDate,
        endDate,
        rent: monthlyRent,
        deposit: property.securityDeposit * unitsLeased,
        leaseStatus: "Pending",
        unitsLeased,
        unitNumbers: application.unitNumber,
        unitNumber: application.unitNumber,
        propertyId: application.propertyId,
        tenantCognitoId: application.tenantCognitoId,
        lawyerStampUrl: stampSnapshotUrl,
        // Freeze the resolved clause set so the agreement is immutable once issued.
        clausesSnapshot: resolveLeaseClauses(property) as unknown as Prisma.InputJsonValue,
      },
    });

    // Auto-generate the payment schedule from the same term-capped builder used
    // to bill the move-in invoice, so the invoice's rentAmount always equals the
    // first scheduled payment's amountDue — and a 6-month lease never bills a
    // full year. The final installment is pro-rated to the months remaining.
    const schedule = buildRentSchedule(property, startDate, endDate, unitsLeased);
    const payments = schedule.map((period) => ({
      leaseId: newLease.id,
      amountDue: period.amount,
      amountPaid: 0,
      dueDate: period.dueDate,
      paymentStatus: "Pending" as const,
    }));
    if (payments.length > 0) {
      await tx.payment.createMany({ data: payments });

      // Mark the first payment as Paid since rent was included in the move-in invoice
      if (invoice.rentAmount > 0) {
        const firstPayment = await tx.payment.findFirst({
          where: { leaseId: newLease.id },
          orderBy: { dueDate: "asc" },
        });
        if (firstPayment) {
          await tx.payment.update({
            where: { id: firstPayment.id },
            data: {
              amountPaid: firstPayment.amountDue,
              paymentStatus: "Paid",
              paymentDate: new Date(),
            },
          });
        }
      }
    }

    // Allocate physical units to this lease (occupancy). Take Available units
    // first; create any shortfall so occupancy stays consistent even if the
    // unit inventory lagged behind totalUnits. One lease can occupy many units
    // (multi-unit) — billing still reads Lease.unitsLeased.
    const available = await tx.unit.findMany({
      where: { propertyId: application.propertyId, status: "Available", currentLeaseId: null },
      orderBy: { label: "asc" },
      take: unitsLeased,
      select: { id: true },
    });
    const allocatedIds = available.map((u) => u.id);
    if (allocatedIds.length > 0) {
      await tx.unit.updateMany({
        where: { id: { in: allocatedIds } },
        data: { status: "Occupied", currentLeaseId: newLease.id },
      });
    }
    const shortfall = unitsLeased - allocatedIds.length;
    if (shortfall > 0) {
      const existingCount = await tx.unit.count({ where: { propertyId: application.propertyId } });
      await tx.unit.createMany({
        data: Array.from({ length: shortfall }, (_, i) => ({
          propertyId: application.propertyId,
          label: `Unit ${existingCount + i + 1}`,
          status: "Occupied" as const,
          currentLeaseId: newLease.id,
        })),
      });
    }

    // Connect tenant to property
    await tx.property.update({
      where: { id: application.propertyId },
      data: { tenants: { connect: { cognitoId: application.tenantCognitoId } } },
    });

    // Link lease to application and invoice
    await tx.application.update({
      where: { id: application.id },
      data: { leaseId: newLease.id },
    });
    await tx.moveInInvoice.update({
      where: { id: invoiceId },
      data: { leaseId: newLease.id },
    });

    // Create escrow hold for security deposit
    if (invoice.securityDeposit && invoice.securityDeposit > 0) {
      await tx.escrowHold.create({
        data: {
          leaseId: newLease.id,
          tenantCognitoId: application.tenantCognitoId,
          amount: invoice.securityDeposit,
          type: "SecurityDeposit",
          status: "Held",
        },
      });
    }

    return newLease;
  });

  // Create payout records for all fee components
  await createPayoutsForMoveInPayment(invoiceId);

  // Triple-notify tenant: move-in payment confirmed
  await tripleNotify({
    userCognitoId: application.tenantCognitoId,
    userType: "tenant",
    type: "MoveInPaymentReceived",
    title: "Move-In Payment Confirmed",
    message: `Your move-in payment for "${property.name}" has been confirmed.`,
    metadata: { leaseId: lease.id, propertyName: property.name },
    socketEvent: "move_in_payment_confirmed",
    socketData: { leaseId: lease.id, propertyName: property.name },
    emailFn: () =>
      sendMoveInPaymentReceipt({
        tenantEmail: tenant.email,
        tenantName: tenant.name,
        propertyName: property.name,
        totalAmount: invoice.totalAmount,
        reference: invoice.paystackReference || "",
      }),
  });

  // Triple-notify tenant: lease created, ready for signing
  await tripleNotify({
    userCognitoId: application.tenantCognitoId,
    userType: "tenant",
    type: "LeaseCreated",
    title: "Lease Ready for Signing",
    message: `Your lease for "${property.name}" has been created. Please review and sign it.`,
    metadata: { leaseId: lease.id, propertyName: property.name },
    socketEvent: "lease_created",
    socketData: { leaseId: lease.id, propertyName: property.name },
    emailFn: () =>
      sendLeaseReadyForSigningNotification({
        tenantEmail: tenant.email,
        tenantName: tenant.name,
        propertyName: property.name,
        startDate: startDate.toLocaleDateString(),
        endDate: endDate.toLocaleDateString(),
        rent: monthlyRent,
      }),
  });

  // Triple-notify tenant: deposit held in escrow
  if (invoice.securityDeposit && invoice.securityDeposit > 0) {
    await tripleNotify({
      userCognitoId: application.tenantCognitoId,
      userType: "tenant",
      type: "DepositHeld",
      title: "Security Deposit Held",
      message: `Your security deposit of ₦${invoice.securityDeposit.toLocaleString()} for "${property.name}" is held in escrow.`,
      metadata: { leaseId: lease.id, propertyName: property.name, amount: invoice.securityDeposit },
      socketEvent: "deposit_held",
      socketData: { leaseId: lease.id, propertyName: property.name, amount: invoice.securityDeposit },
      emailFn: () =>
        sendDepositHeldNotification({
          tenantEmail: tenant.email,
          tenantName: tenant.name,
          propertyName: property.name,
          amount: invoice.securityDeposit!,
        }),
    });
  }

  // Triple-notify manager: lease created, pending signature
  if (property.manager) {
    await tripleNotify({
      userCognitoId: property.managerCognitoId,
      userType: "manager",
      type: "LeaseCreated",
      title: "New Lease Created",
      message: `${tenant.name} has completed the move-in payment for "${property.name}". Lease is pending signature.`,
      metadata: { leaseId: lease.id, propertyName: property.name, tenantName: tenant.name },
      socketEvent: "lease_created",
      socketData: { leaseId: lease.id, propertyName: property.name, tenantName: tenant.name },
      emailFn: () =>
        sendLeaseCreatedNotification({
          tenantEmail: property.manager!.email,
          tenantName: property.manager!.name,
          propertyName: property.name,
          startDate: startDate.toLocaleDateString(),
          endDate: endDate.toLocaleDateString(),
          rent: property.pricePerMonth * unitsLeased,
        }),
    });
  }

  return { leaseId: lease.id, alreadyProcessed: false };
}
