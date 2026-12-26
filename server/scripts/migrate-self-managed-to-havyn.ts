/**
 * Migrate existing SELF-MANAGED landlord properties onto the Havyn managing
 * agent. Self-managed = managerAuthId == landlordAuthId.
 *
 * DRY-RUN by default (prints what it would do). Pass --apply to mutate.
 *   npx ts-node scripts/migrate-self-managed-to-havyn.ts            # dry run
 *   npx ts-node scripts/migrate-self-managed-to-havyn.ts --apply    # execute
 *
 * Idempotent (skips properties already on Havyn). Every change is written to the
 * AuditLog. Does NOT touch landlord-with-third-party-agent properties (category
 * B in the impact report) — that's a separate policy decision.
 *
 * Per property it: sets managerAuthId = HAVYN_AGENT (keeps landlordAuthId)
 * and clears PropertyPayoutConfig.agentFeeRecipientAuthId so the agency fee
 * routes to Havyn. Orphaned landlord shadow-Manager rows are left in place.
 */
import { prisma } from "../src/lib/prisma";
import { HAVYN_AGENT_AUTH_ID } from "../src/lib/havynAgent";
import { safeRecordAudit } from "../src/lib/audit";

process.on("unhandledRejection", () => {});
const APPLY = process.argv.includes("--apply");

async function main() {
  // Guard: the Havyn agent must exist before we point properties at it.
  const havyn = await prisma.manager.findUnique({ where: { authId: HAVYN_AGENT_AUTH_ID } });
  if (!havyn) {
    console.error(`Havyn agent (${HAVYN_AGENT_AUTH_ID}) not found. Run scripts/ensure-havyn-agent.ts first.`);
    process.exit(1);
  }

  const selfManaged = await prisma.property.findMany({
    where: {
      status: { not: "Removed" },
      landlordAuthId: { not: null },
      NOT: { managerAuthId: HAVYN_AGENT_AUTH_ID },
    },
    select: { id: true, name: true, managerAuthId: true, landlordAuthId: true },
  });
  // Keep only true self-managed (manager == landlord).
  const targets = selfManaged.filter((p) => p.managerAuthId === p.landlordAuthId);

  console.log(`\n${APPLY ? "APPLYING" : "DRY RUN"} — ${targets.length} self-managed propert${targets.length === 1 ? "y" : "ies"} to migrate.\n`);
  if (targets.length === 0) {
    console.log("Nothing to migrate.");
    return;
  }

  let migrated = 0;
  for (const p of targets) {
    console.log(`  #${p.id} "${p.name}" manager ${p.managerAuthId} → ${HAVYN_AGENT_AUTH_ID}`);
    if (!APPLY) continue;

    await prisma.$transaction(async (tx) => {
      await tx.property.update({
        where: { id: p.id },
        data: { managerAuthId: HAVYN_AGENT_AUTH_ID },
      });
      // Clear any agent-fee pin to the (former self-managing) landlord.
      await tx.propertyPayoutConfig.updateMany({
        where: { propertyId: p.id, agentFeeRecipientAuthId: p.landlordAuthId },
        data: { agentFeeRecipientAuthId: null, agentFeeRecipientType: null },
      });
    });

    await safeRecordAudit({
      action: "property.migrated_to_havyn_agent",
      entityType: "Property",
      entityId: p.id,
      before: { managerAuthId: p.managerAuthId },
      after: { managerAuthId: HAVYN_AGENT_AUTH_ID, landlordAuthId: p.landlordAuthId },
      actor: { actorType: "System", actorId: "script:migrate-self-managed-to-havyn" },
    });
    migrated++;
  }

  console.log(`\n${APPLY ? `Migrated ${migrated} properties.` : "Dry run only — re-run with --apply to execute."}\n`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });
