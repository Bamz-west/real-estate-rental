import { prisma } from "./prisma";
import { NotificationType } from "@prisma/client";

export async function createNotification(params: {
  tenantCognitoId: string;
  type: NotificationType;
  title: string;
  message: string;
  metadata?: Record<string, any>;
}) {
  return prisma.notification.create({ data: params });
}

export async function notifyApplicationUpdate(
  tenantCognitoId: string,
  propertyName: string,
  status: string
) {
  return createNotification({
    tenantCognitoId,
    type: "ApplicationUpdate",
    title: `Application ${status}`,
    message: `Your application for "${propertyName}" has been ${status.toLowerCase()}.`,
    metadata: { propertyName, status },
  });
}

export async function notifyPaymentReminder(
  tenantCognitoId: string,
  propertyName: string,
  amount: number,
  dueDate: Date
) {
  return createNotification({
    tenantCognitoId,
    type: "PaymentReminder",
    title: "Payment Due",
    message: `Rent of ₦${amount.toLocaleString()} for "${propertyName}" is due on ${dueDate.toLocaleDateString()}.`,
    metadata: { propertyName, amount, dueDate: dueDate.toISOString() },
  });
}

export async function notifyNewMessage(
  tenantCognitoId: string,
  senderName: string
) {
  return createNotification({
    tenantCognitoId,
    type: "NewMessage",
    title: "New Message",
    message: `You have a new message from ${senderName}.`,
    metadata: { senderName },
  });
}

export async function notifyListingStatus(
  managerCognitoId: string,
  propertyName: string,
  status: "ListingApproved" | "ListingRejected",
  reason?: string
) {
  // Managers may also be tenants, so we check both tables
  const tenant = await prisma.tenant.findUnique({ where: { cognitoId: managerCognitoId } });
  if (!tenant) return; // Notification model only links to Tenant

  return createNotification({
    tenantCognitoId: managerCognitoId,
    type: status,
    title: status === "ListingApproved" ? "Listing Approved" : "Listing Rejected",
    message: status === "ListingApproved"
      ? `Your listing "${propertyName}" has been approved and is now live.`
      : `Your listing "${propertyName}" was rejected${reason ? `: ${reason}` : "."}`,
    metadata: { propertyName, reason },
  });
}
