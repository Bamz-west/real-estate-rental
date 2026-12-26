/**
 * Idempotently ensure the Havyn managing-agent Manager record exists.
 * Run once per environment (dev/staging/prod):
 *   npx ts-node scripts/ensure-havyn-agent.ts
 */
import { prisma } from "../src/lib/prisma";
import { HAVYN_AGENT_PROFILE, HAVYN_AGENT_AUTH_ID } from "../src/lib/havynAgent";

async function main() {
  const existing = await prisma.manager.findUnique({
    where: { authId: HAVYN_AGENT_AUTH_ID },
  });
  if (existing) {
    console.log(`Havyn agent already exists: ${HAVYN_AGENT_AUTH_ID} ("${existing.name}")`);
    return;
  }
  const created = await prisma.manager.create({
    data: {
      authId: HAVYN_AGENT_PROFILE.authId,
      name: HAVYN_AGENT_PROFILE.name,
      email: HAVYN_AGENT_PROFILE.email,
      phoneNumber: HAVYN_AGENT_PROFILE.phoneNumber,
      agencyName: HAVYN_AGENT_PROFILE.agencyName,
      isVerified: HAVYN_AGENT_PROFILE.isVerified,
      verifiedAt: new Date(),
      verificationStatus: "approved",
    },
  });
  console.log(`Created Havyn agent Manager #${created.id} (${created.authId})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
