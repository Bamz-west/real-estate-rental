import { prisma } from "./prisma";
import { NotificationType } from "@prisma/client";
import { emitToUser } from "./socket";

/**
 * Resolve a authId to an email + display name, regardless of role.
 * Used when a notification recipient could be a tenant, manager or landlord
 * (e.g. chat messages and payouts) and we need to reach them by email.
 */
export async function resolveUserContact(
  authId: string
): Promise<{ email: string; name: string; userType: "tenant" | "manager" | "landlord" } | null> {
  const [tenant, manager, landlord] = await Promise.all([
    prisma.tenant.findUnique({ where: { authId }, select: { email: true, name: true } }),
    prisma.manager.findUnique({ where: { authId }, select: { email: true, name: true } }),
    prisma.landlord.findUnique({ where: { authId }, select: { email: true, name: true } }),
  ]);
  if (tenant?.email) return { email: tenant.email, name: tenant.name, userType: "tenant" };
  if (manager?.email) return { email: manager.email, name: manager.name, userType: "manager" };
  if (landlord?.email) return { email: landlord.email, name: landlord.name, userType: "landlord" };
  return null;
}

export async function createNotification(params: {
  userAuthId: string;
  userType: "tenant" | "manager" | "landlord" | "admin";
  type: NotificationType;
  title: string;
  message: string;
  metadata?: Record<string, any>;
}) {
  return prisma.notification.create({
    data: {
      userAuthId: params.userAuthId,
      userType: params.userType,
      tenantAuthId: params.userType === "tenant" ? params.userAuthId : null,
      type: params.type,
      title: params.title,
      message: params.message,
      metadata: params.metadata,
    },
  });
}

/**
 * Send DB notification + socket event + email (non-blocking) in one call.
 */
export async function tripleNotify(params: {
  userAuthId: string;
  userType: "tenant" | "manager" | "landlord" | "admin";
  type: NotificationType;
  title: string;
  message: string;
  metadata?: Record<string, any>;
  socketEvent: string;
  socketData: Record<string, any>;
  emailFn?: () => Promise<void>;
}) {
  // 1. DB notification
  await createNotification({
    userAuthId: params.userAuthId,
    userType: params.userType,
    type: params.type,
    title: params.title,
    message: params.message,
    metadata: params.metadata,
  });

  // 2. Socket event (real-time)
  emitToUser(params.userAuthId, params.socketEvent, params.socketData);

  // 3. Email (non-blocking)
  if (params.emailFn) {
    params.emailFn().catch((err) => console.error("Email send error:", err.message));
  }
}

export async function notifyApplicationUpdate(
  tenantAuthId: string,
  propertyName: string,
  status: string
) {
  return createNotification({
    userAuthId: tenantAuthId,
    userType: "tenant",
    type: "ApplicationUpdate",
    title: `Application ${status}`,
    message: `Your application for "${propertyName}" has been ${status.toLowerCase()}.`,
    metadata: { propertyName, status },
  });
}

export async function notifyPaymentReminder(
  tenantAuthId: string,
  propertyName: string,
  amount: number,
  dueDate: Date
) {
  return createNotification({
    userAuthId: tenantAuthId,
    userType: "tenant",
    type: "PaymentReminder",
    title: "Payment Due",
    message: `Rent of ₦${amount.toLocaleString()} for "${propertyName}" is due on ${dueDate.toLocaleDateString()}.`,
    metadata: { propertyName, amount, dueDate: dueDate.toISOString() },
  });
}

export async function notifyNewMessage(
  tenantAuthId: string,
  senderName: string
) {
  return createNotification({
    userAuthId: tenantAuthId,
    userType: "tenant",
    type: "NewMessage",
    title: "New Message",
    message: `You have a new message from ${senderName}.`,
    metadata: { senderName },
  });
}

export async function notifyListingStatus(
  managerAuthId: string,
  propertyName: string,
  status: "ListingApproved" | "ListingRejected",
  reason?: string
) {
  return createNotification({
    userAuthId: managerAuthId,
    userType: "manager",
    type: status,
    title: status === "ListingApproved" ? "Listing Approved" : "Listing Rejected",
    message: status === "ListingApproved"
      ? `Your listing "${propertyName}" has been approved and is now live.`
      : `Your listing "${propertyName}" was rejected${reason ? `: ${reason}` : "."}`,
    metadata: { propertyName, reason },
  });
}
