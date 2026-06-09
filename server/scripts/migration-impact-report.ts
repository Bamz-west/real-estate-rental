/**
 * READ-ONLY migration-impact report: moving existing landlord properties onto the
 * Havyn managing agent. Makes NO changes. Run:
 *   npx ts-node scripts/migration-impact-report.ts
 *
 * Categories:
 *   A. SELF-MANAGED  (managerCognitoId == landlordCognitoId) — primary target.
 *   B. THIRD-PARTY AGENT (landlord set, manager != landlord, manager != Havyn) —
 *      a policy decision: grandfather the agent, or also move to Havyn?
 *   C. INDEPENDENT AGENT (no landlord) — NOT migrated.
 *   D. Already Havyn-managed — nothing to do.
 */
import { prisma } from "../src/lib/prisma";
import { HAVYN_AGENT_COGNITO_ID } from "../src/lib/havynAgent";

process.on("unhandledRejection", () => {});
const line = () => console.log("─".repeat(72));

async function main() {
  console.log("\n══════ MIGRATION IMPACT REPORT (READ-ONLY) ══════\n");

  const all = await prisma.property.findMany({
    where: { status: { not: "Removed" } },
    select: { id: true, name: true, managerCognitoId: true, landlordCognitoId: true },
  });

  const selfManaged = all.filter((p) => p.landlordCognitoId && p.managerCognitoId === p.landlordCognitoId);
  const thirdParty = all.filter(
    (p) => p.landlordCognitoId && p.managerCognitoId !== p.landlordCognitoId && p.managerCognitoId !== HAVYN_AGENT_COGNITO_ID
  );
  const independentAgent = all.filter((p) => !p.landlordCognitoId);
  const alreadyHavyn = all.filter((p) => p.managerCognitoId === HAVYN_AGENT_COGNITO_ID);

  console.log("CATEGORIES");
  line();
  console.log(`A. Self-managed (PRIMARY migration target): ${selfManaged.length}`);
  console.log(`B. Landlord w/ third-party agent (policy decision): ${thirdParty.length}`);
  console.log(`C. Independent-agent listings (NOT migrated): ${independentAgent.length}`);
  console.log(`D. Already Havyn-managed: ${alreadyHavyn.length}`);
  console.log("");

  if (selfManaged.length === 0) {
    console.log("No self-managed properties to migrate.");
  } else {
    const ids = selfManaged.map((p) => p.id);

    // Lease exposure on the target set
    const leases = await prisma.lease.groupBy({
      by: ["leaseStatus"],
      where: { propertyId: { in: ids } },
      _count: true,
    });
    const inFlight = await prisma.lease.count({
      where: { propertyId: { in: ids }, leaseStatus: { in: ["Pending", "TenantSigned"] } },
    });
    const active = await prisma.lease.count({
      where: { propertyId: { in: ids }, leaseStatus: "Active" },
    });

    const pendingApps = await prisma.application.count({
      where: { propertyId: { in: ids }, status: "Pending" } });
    const openMaint = await prisma.maintenanceRequest.count({
      where: { propertyId: { in: ids }, status: { in: ["Submitted", "Acknowledged", "InProgress"] } } });
    const activeBookings = await prisma.booking.count({
      where: { propertyId: { in: ids }, status: { in: ["Pending", "Confirmed", "CheckedIn"] } } });

    // Payout configs that pin the agent fee to the (self-managing) landlord —
    // these MUST be cleared so the agency fee routes to Havyn post-migration.
    const payoutConfigs = await prisma.propertyPayoutConfig.findMany({
      where: { propertyId: { in: ids }, agentFeeRecipientCognitoId: { not: null } },
      select: { propertyId: true, agentFeeRecipientCognitoId: true },
    });

    console.log("A. SELF-MANAGED — EXPOSURE");
    line();
    console.log(`Properties: ${selfManaged.length}`);
    console.log(`Distinct landlords (shadow Manager rows that orphan): ${new Set(selfManaged.map((p) => p.landlordCognitoId)).size}`);
    console.log(`Leases by status:`);
    leases.forEach((l) => console.log(`   ${l.leaseStatus}: ${l._count}`));
    console.log(`>>> ACTIVE leases (signatures already captured on lease; safe): ${active}`);
    console.log(`>>> IN-FLIGHT leases (Pending/TenantSigned — Havyn would take over signing): ${inFlight}`);
    console.log(`Pending applications: ${pendingApps}`);
    console.log(`Open maintenance: ${openMaint}`);
    console.log(`Active bookings: ${activeBookings}`);
    console.log(`PropertyPayoutConfig rows pinning agent fee to landlord (must clear): ${payoutConfigs.length}`);
    console.log("");
    console.log("Sample (first 10):");
    selfManaged.slice(0, 10).forEach((p) => console.log(`   #${p.id} "${p.name}" landlord=${p.landlordCognitoId}`));
  }

  console.log("");
  console.log("WHAT MIGRATION WOULD DO (per self-managed property):");
  line();
  console.log("  • set managerCognitoId = HAVYN_AGENT (keep landlordCognitoId)");
  console.log("  • clear PropertyPayoutConfig.agentFeeRecipientCognitoId (→ agency fee to Havyn)");
  console.log("  • leave the orphaned landlord shadow-Manager row in place (referenced by");
  console.log("    historical lease signatures via name snapshot; harmless)");
  console.log("  • the landlord loses the manager view, keeps the read-only 'Managed by Havyn' view");
  console.log("  • in-flight leases auto-countersign on next tenant action; active leases untouched");
  console.log("\n══════ END (no changes made) ══════\n");
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });
