import { prisma } from "./prisma";
import { tripleNotify } from "./notifications";
import { sendLeaseActivatedNotification } from "./email";
import { isHavynAgent } from "./havynAgent";

/**
 * Auto-countersign a lease on a Havyn-managed property, on Havyn's behalf, using
 * the platform e-signature. This removes the human bottleneck: a Havyn-managed
 * lease activates the moment the tenant signs. Ops can still see/override it.
 *
 * Returns true if it acted (property is Havyn-managed and lease was TenantSigned).
 * Idempotent — a second call after activation is a no-op (status no longer
 * TenantSigned).
 */
export async function autoCountersignHavynLease(leaseId: number): Promise<boolean> {
  const lease = await prisma.lease.findUnique({
    where: { id: leaseId },
    include: { property: { include: { manager: true, landlord: true } }, tenant: true },
  });
  if (!lease) return false;
  if (!isHavynAgent(lease.property.managerCognitoId)) return false;
  if (lease.leaseStatus !== "TenantSigned") return false;

  // Havyn's e-signature: platform setting → the Havyn agent's stored signature.
  const setting = await prisma.platformSetting.findUnique({
    where: { key: "havynAgentSignatureUrl" },
  });
  const signatureUrl = setting?.value || lease.property.manager?.signatureUrl || null;

  // Record that Havyn signed AS the landlord's authorised managing agent — the
  // authority delegated at ownership/authority verification. Surfacing the
  // owner on the signature keeps the chain of authority explicit on the lease.
  const landlordName = lease.property.landlord?.name?.trim();
  const signedByName = landlordName
    ? `Havyn Property Management (on behalf of ${landlordName})`
    : "Havyn Property Management";

  await prisma.lease.update({
    where: { id: leaseId },
    data: {
      managerSignedAt: new Date(),
      managerSignedIp: "havyn-auto",
      managerSignedByName: signedByName,
      managerSignatureUrl: signatureUrl,
      leaseStatus: "Active",
    },
  });

  await tripleNotify({
    userCognitoId: lease.tenantCognitoId,
    userType: "tenant",
    type: "LeaseActivated",
    title: "Lease Activated",
    message: `Your lease for "${lease.property.name}" is now active — Havyn has co-signed as managing agent.`,
    metadata: { leaseId: lease.id, propertyName: lease.property.name },
    socketEvent: "lease_activated",
    socketData: { leaseId: lease.id, propertyName: lease.property.name },
    emailFn: () =>
      sendLeaseActivatedNotification({
        tenantEmail: lease.tenant.email,
        tenantName: lease.tenant.name,
        propertyName: lease.property.name,
      }),
  });

  return true;
}
