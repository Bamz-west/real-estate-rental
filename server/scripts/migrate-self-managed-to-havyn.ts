/**
 * Migrate existing SELF-MANAGED landlord properties onto the Havyn managing
 * agent. Self-managed = managerCognitoId == landlordCognitoId.
 *
 * DRY-RUN by default (prints what it would do). Pass --apply to mutate.
 *   npx ts-node scripts/migrate-self-managed-to-havyn.ts            # dry run
 *   npx ts-node scripts/migrate-self-managed-to-havyn.ts --apply    # execute
 *
 * Idempotent (skips properties already on Havyn). Every change is written to the
 * AuditLog. Does NOT touch landlord-with-third-party-agent properties (category
 * B in the impact report) — that's a separate policy decision.
 *
 * Per property it: sets managerCognitoId = HAVYN_AGENT (keeps landlordCognitoId)
 * and clears PropertyPayoutConfig.agentFeeRecipientCognitoId so the agency fee
 * routes to Havyn. Orphaned landlord shadow-Manager rows are left in place.
 */
import { prisma } from "../src/lib/prisma";
import { HAVYN_AGENT_COGNITO_ID } from "../src/lib/havynAgent";
import { safeRecordAudit } from "../src/lib/audit";

process.on("unhandledRejection", () => {});
const APPLY = process.argv.includes("--apply");

async function main() {
  // Guard: the Havyn agent must exist before we point properties at it.
  const havyn = await prisma.manager.findUnique({ where: { cognitoId: HAVYN_AGENT_COGNITO_ID } });
  if (!havyn) {
    console.error(`Havyn agent (${HAVYN_AGENT_COGNITO_ID}) not found. Run scripts/ensure-havyn-agent.ts first.`);
    process.exit(1);
  }

  const selfManaged = await prisma.property.findMany({
    where: {
      status: { not: "Removed" },
      landlordCognitoId: { not: null },
      NOT: { managerCognitoId: HAVYN_AGENT_COGNITO_ID },
    },
    select: { id: true, name: true, managerCognitoId: true, landlordCognitoId: true },
  });
  // Keep only true self-managed (manager == landlord).
  const targets = selfManaged.filter((p) => p.managerCognitoId === p.landlordCognitoId);

  console.log(`\n${APPLY ? "APPLYING" : "DRY RUN"} — ${targets.length} self-managed propert${targets.length === 1 ? "y" : "ies"} to migrate.\n`);
  if (targets.length === 0) {
    console.log("Nothing to migrate.");
    return;
  }

  let migrated = 0;
  for (const p of targets) {
    console.log(`  #${p.id} "${p.name}" manager ${p.managerCognitoId} → ${HAVYN_AGENT_COGNITO_ID}`);
    if (!APPLY) continue;

    await prisma.$transaction(async (tx) => {
      await tx.property.update({
        where: { id: p.id },
        data: { managerCognitoId: HAVYN_AGENT_COGNITO_ID },
      });
      // Clear any agent-fee pin to the (former self-managing) landlord.
      await tx.propertyPayoutConfig.updateMany({
        where: { propertyId: p.id, agentFeeRecipientCognitoId: p.landlordCognitoId },
        data: { agentFeeRecipientCognitoId: null, agentFeeRecipientType: null },
      });
    });

    await safeRecordAudit({
      action: "property.migrated_to_havyn_agent",
      entityType: "Property",
      entityId: p.id,
      before: { managerCognitoId: p.managerCognitoId },
      after: { managerCognitoId: HAVYN_AGENT_COGNITO_ID, landlordCognitoId: p.landlordCognitoId },
      actor: { actorType: "System", actorId: "script:migrate-self-managed-to-havyn" },
    });
    migrated++;
  }

  console.log(`\n${APPLY ? `Migrated ${migrated} properties.` : "Dry run only — re-run with --apply to execute."}\n`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(async () => { await prisma.$disconnect(); });
