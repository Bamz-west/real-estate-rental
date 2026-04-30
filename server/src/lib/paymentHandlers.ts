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
  const rentAmount = application.property.pricePerMonth * unitsLeased;
  const agencyFee = application.property.agencyFee ?? null;
  const legalFee = application.property.legalFee ?? null;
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
 * Handle successful move-in invoice payment.
 * Creates lease, payment schedule, escrow hold.
 * Called by both verifyMoveInPayment (redirect) and paystackWebhook.
 * Idempotent — returns early if already processed.
 */
export async function handleMoveInPaymentSuccess(invoiceId: number): Promise<{
  leaseId: number;
  alreadyProcessed: boolean;
}> {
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

  // Calculate lease dates
  const startDate = application.moveInDate ? new Date(application.moveInDate) : new Date();
  const endDate = new Date(startDate);
  const term = application.preferredLeaseTerm || "OneYear";
  switch (term) {
    case "Monthly": endDate.setMonth(endDate.getMonth() + 1); break;
    case "SixMonths": endDate.setMonth(endDate.getMonth() + 6); break;
    case "TwoYears": endDate.setFullYear(endDate.getFullYear() + 2); break;
    default: endDate.setFullYear(endDate.getFullYear() + 1); break;
  }

  const unitsLeased = application.unitsRequested || 1;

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
        rent: property.pricePerMonth * unitsLeased,
        deposit: property.securityDeposit * unitsLeased,
        leaseStatus: "Pending",
        unitsLeased,
        unitNumbers: application.unitNumber,
        unitNumber: application.unitNumber,
        propertyId: application.propertyId,
        tenantCognitoId: application.tenantCognitoId,
        lawyerStampUrl: stampSnapshotUrl,
      },
    });

    // Auto-generate payment schedule
    const frequency = property.paymentFrequency || "Monthly";
    const payments = [];
    const payDate = new Date(startDate);
    const baseRent = property.pricePerMonth * unitsLeased;

    let intervalMonths: number;
    let amountPerPeriod: number;
    switch (frequency) {
      case "Quarterly":
        intervalMonths = 3;
        amountPerPeriod = baseRent * 3;
        break;
      case "Biannually":
        intervalMonths = 6;
        amountPerPeriod = baseRent * 6;
        break;
      case "Annually":
        intervalMonths = 12;
        amountPerPeriod = property.pricePerAnnum
          ? property.pricePerAnnum * unitsLeased
          : baseRent * 12;
        break;
      default:
        intervalMonths = 1;
        amountPerPeriod = baseRent;
        break;
    }

    while (payDate < endDate) {
      payments.push({
        leaseId: newLease.id,
        amountDue: amountPerPeriod,
        amountPaid: 0,
        dueDate: new Date(payDate),
        paymentStatus: "Pending" as const,
      });
      payDate.setMonth(payDate.getMonth() + intervalMonths);
    }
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
        rent: property.pricePerMonth * unitsLeased,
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
