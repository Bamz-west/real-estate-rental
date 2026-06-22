import { Request, Response } from "express";
import { prisma } from "../lib/prisma";
import { tripleNotify } from "../lib/notifications";
import {
  sendLeaseRenewalRequestNotification,
  sendLeaseRenewalDecisionNotification,
} from "../lib/email";
import { getLawyerStampUrl } from "../lib/platformSettings";
import { buildRentSchedule } from "../lib/rentPeriod";
import { renewalAgencyFee } from "../lib/fees";

// Renewal window: tenants may request from 60 days before lease end through a
// 14-day grace period after. Outside this, a renewal isn't offered.
const RENEWAL_WINDOW_BEFORE_DAYS = 60;
const RENEWAL_GRACE_AFTER_DAYS = 14;

/**
 * Resolve the property manager or self-managing landlord for notifications.
 */
async function resolvePropertyOwner(property: { managerCognitoId: string; landlordCognitoId: string | null }) {
  // Try manager first
  const manager = await prisma.manager.findUnique({
    where: { cognitoId: property.managerCognitoId },
    select: { cognitoId: true, name: true, email: true },
  });
  if (manager) {
    return { id: manager.cognitoId, type: "manager" as const, name: manager.name, email: manager.email };
  }

  // Fall back to landlord (self-managing)
  if (property.landlordCognitoId) {
    const landlord = await prisma.landlord.findUnique({
      where: { cognitoId: property.landlordCognitoId },
      select: { cognitoId: true, name: true, email: true },
    });
    if (landlord) {
      return { id: landlord.cognitoId, type: "landlord" as const, name: landlord.name, email: landlord.email };
    }
  }

  return null;
}

export const requestRenewal = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const cognitoId = req.user?.id;

    const lease = await prisma.lease.findUnique({
      where: { id: Number(id) },
      include: { property: true, tenant: true },
    });
    if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }
    if (lease.tenantCognitoId !== cognitoId) { res.status(403).json({ message: "Not your lease" }); return; }
    if (lease.renewalStatus === "Requested") { res.status(400).json({ message: "Renewal already requested" }); return; }

    // Renewal window: open from 60 days before lease end until 14 days after.
    // Earlier than that is premature; later, the tenancy must be re-applied for
    // (a fresh let, with full agency + legal + application fees).
    const now = new Date();
    const windowOpens = new Date(lease.endDate);
    windowOpens.setDate(windowOpens.getDate() - RENEWAL_WINDOW_BEFORE_DAYS);
    const windowCloses = new Date(lease.endDate);
    windowCloses.setDate(windowCloses.getDate() + RENEWAL_GRACE_AFTER_DAYS);
    if (now < windowOpens) {
      res.status(400).json({
        message: `Renewal opens ${RENEWAL_WINDOW_BEFORE_DAYS} days before your lease ends (from ${windowOpens.toLocaleDateString()}).`,
      });
      return;
    }
    if (now > windowCloses) {
      res.status(400).json({
        message: "The renewal window has closed. Please submit a new application for this property.",
      });
      return;
    }

    // Tenant may request a different term length; the manager confirms it.
    const requestedMonths = Number(req.body.requestedTermMonths) || null;
    const baseNote = (req.body.note || "").trim();
    const renewalNote =
      requestedMonths
        ? `[Requested term: ${requestedMonths} months] ${baseNote}`.trim()
        : baseNote || null;

    const updated = await prisma.lease.update({
      where: { id: Number(id) },
      data: { renewalStatus: "Requested", renewalNote },
      include: { property: true },
    });

    // Resolve the correct recipient (manager or self-managing landlord)
    const owner = await resolvePropertyOwner(updated.property);

    if (owner) {
      await tripleNotify({
        userCognitoId: owner.id,
        userType: owner.type,
        type: "RenewalRequested",
        title: "Lease Renewal Requested",
        message: `${lease.tenant.name} has requested to renew their lease for "${updated.property.name}".`,
        metadata: { leaseId: updated.id, propertyName: updated.property.name, tenantName: lease.tenant.name },
        socketEvent: "renewal_requested",
        socketData: { leaseId: updated.id, propertyName: updated.property.name, tenantName: lease.tenant.name },
        emailFn: () =>
          sendLeaseRenewalRequestNotification({
            managerEmail: owner.email,
            managerName: owner.name,
            tenantName: lease.tenant.name,
            propertyName: updated.property.name,
          }),
      });
    }

    res.json(updated);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const processRenewal = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { action, newRent, durationMonths } = req.body; // action: "approve" | "reject"
    const cognitoId = req.user?.id;

    const lease = await prisma.lease.findUnique({
      where: { id: Number(id) },
      include: { property: true, tenant: true },
    });

    if (!lease) { res.status(404).json({ message: "Lease not found" }); return; }

    // Allow manager, self-managing landlord, or platform admin (ops console
    // processes renewals for Havyn-managed properties via PUT /ops/renewals/:id).
    const isManager = lease.property.managerCognitoId === cognitoId;
    const isLandlord = lease.property.landlordCognitoId === cognitoId;
    const isAdmin = req.user?.role === "admin";
    if (!isManager && !isLandlord && !isAdmin) { res.status(403).json({ message: "Not your property" }); return; }
    if (lease.renewalStatus !== "Requested") { res.status(400).json({ message: "No pending renewal request" }); return; }

    if (action === "reject") {
      await prisma.lease.update({
        where: { id: Number(id) },
        data: { renewalStatus: "Rejected" },
      });

      await tripleNotify({
        userCognitoId: lease.tenantCognitoId,
        userType: "tenant",
        type: "RenewalProcessed",
        title: "Renewal Rejected",
        message: `Your lease renewal request for "${lease.property.name}" has been rejected.`,
        metadata: { leaseId: lease.id, propertyName: lease.property.name, action: "rejected" },
        socketEvent: "renewal_processed",
        socketData: { leaseId: lease.id, propertyName: lease.property.name, action: "rejected" },
        emailFn: () =>
          sendLeaseRenewalDecisionNotification({
            tenantEmail: lease.tenant.email,
            tenantName: lease.tenant.name,
            propertyName: lease.property.name,
            approved: false,
          }),
      });

      res.json({ message: "Renewal rejected" });
      return;
    }

    // Approve: create the renewed lease starting after the current one ends.
    const months = durationMonths || 12;
    const newStartDate = new Date(lease.endDate);
    const newEndDate = new Date(newStartDate);
    newEndDate.setMonth(newEndDate.getMonth() + months);

    // The property may have been re-priced; honour an explicit newRent override,
    // else carry the existing monthly rent. Fees are computed off the annual rent.
    const property = lease.property;
    const units = lease.unitsLeased || 1;
    const monthlyRent = newRent || lease.rent;
    // Build a rent-period input that reflects the agreed renewal rent so the
    // schedule + invoice line stay consistent with the main billing fix.
    const rentInput = {
      pricePerMonth: monthlyRent,
      pricePerAnnum: monthlyRent * 12,
      paymentFrequency: property.paymentFrequency,
    };
    const schedule = buildRentSchedule(rentInput, newStartDate, newEndDate, 1);
    const firstPeriodRent = schedule[0]?.amount ?? 0;
    // Reduced renewal commission (5% of annual rent); legal + application waived.
    const agencyFee = renewalAgencyFee({ pricePerMonth: monthlyRent }, units);

    // Snapshot the platform's current lawyer stamp onto the renewed lease.
    const stampSnapshotUrl = await getLawyerStampUrl();

    const { newLease, invoice } = await prisma.$transaction(async (tx) => {
      await tx.lease.update({
        where: { id: Number(id) },
        data: { renewalStatus: "Approved", renewalRent: monthlyRent },
      });

      const created = await tx.lease.create({
        data: {
          startDate: newStartDate,
          endDate: newEndDate,
          rent: monthlyRent,
          deposit: lease.deposit, // existing deposit rolls over — no new deposit
          unitsLeased: units,
          unitNumbers: lease.unitNumbers,
          unitNumber: lease.unitNumber,
          leaseStatus: "Pending",
          propertyId: lease.propertyId,
          tenantCognitoId: lease.tenantCognitoId,
          lawyerStampUrl: stampSnapshotUrl,
        },
      });

      // Generate the full term-aware payment schedule (renewals previously had
      // NO schedule at all — rent was silently uncollectable).
      await tx.payment.createMany({
        data: schedule.map((period) => ({
          leaseId: created.id,
          amountDue: period.amount,
          amountPaid: 0,
          dueDate: period.dueDate,
          paymentStatus: "Pending" as const,
        })),
      });

      // Renewal invoice = first-period rent + reduced agency fee (no legal,
      // application, or deposit). Paying it activates the renewal; appears in the
      // tenant's existing invoices list. Marked against the new lease.
      const renewalInvoice = await tx.moveInInvoice.create({
        data: {
          leaseId: created.id,
          tenantCognitoId: lease.tenantCognitoId,
          rentAmount: firstPeriodRent,
          agencyFee,
          legalFee: null,
          serviceFee: null,
          securityDeposit: null,
          totalAmount: firstPeriodRent + agencyFee,
        },
      });

      return { newLease: created, invoice: renewalInvoice };
    });

    await tripleNotify({
      userCognitoId: lease.tenantCognitoId,
      userType: "tenant",
      type: "RenewalProcessed",
      title: "Renewal Approved — Payment Required",
      message: `Your renewal for "${lease.property.name}" is approved. Pay your renewal invoice of ₦${invoice.totalAmount.toLocaleString()} (rent + reduced agency fee) to activate it.`,
      metadata: { leaseId: lease.id, newLeaseId: newLease.id, invoiceId: invoice.id, propertyName: lease.property.name, action: "approved" },
      socketEvent: "renewal_processed",
      socketData: { leaseId: lease.id, newLeaseId: newLease.id, invoiceId: invoice.id, propertyName: lease.property.name, action: "approved" },
      emailFn: () =>
        sendLeaseRenewalDecisionNotification({
          tenantEmail: lease.tenant.email,
          tenantName: lease.tenant.name,
          propertyName: lease.property.name,
          approved: true,
        }),
    });

    res.json({ message: "Renewal approved", newLease, invoice });
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};

export const getRenewalRequests = async (req: Request, res: Response): Promise<void> => {
  try {
    const cognitoId = req.user?.id;

    const leases = await prisma.lease.findMany({
      where: {
        OR: [
          { property: { managerCognitoId: cognitoId } },
          { property: { landlordCognitoId: cognitoId } },
        ],
        renewalStatus: "Requested",
      },
      include: {
        property: { select: { id: true, name: true } },
        tenant: { select: { name: true, email: true, phoneNumber: true } },
      },
      orderBy: { endDate: "asc" },
    });

    res.json(leases);
  } catch (error: any) {
    res.status(500).json({ message: `Error: ${error.message}` });
  }
};
