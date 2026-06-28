/**
 * Backfill Unit inventory for existing properties: ensure each property has
 * `totalUnits` Unit rows labelled "Unit 1".."Unit N". Idempotent — re-running
 * only creates missing labels. Existing leases are NOT retro-linked to units
 * (legacy leases keep working via Lease.unitsLeased); occupancy becomes exact
 * going forward as new move-ins allocate units.
 *
 * Run: npx ts-node src/scripts/backfillUnits.ts
 */
import { prisma } from "../lib/prisma";

async function main() {
  const properties = await prisma.property.findMany({
    select: { id: true, totalUnits: true },
  });

  let createdTotal = 0;
  for (const p of properties) {
    const n = Math.max(1, p.totalUnits || 1);
    const existing = await prisma.unit.findMany({
      where: { propertyId: p.id },
      select: { label: true },
    });
    const have = new Set(existing.map((u) => u.label));

    const toCreate: { propertyId: number; label: string }[] = [];
    for (let i = 1; i <= n; i++) {
      const label = `Unit ${i}`;
      if (!have.has(label)) toCreate.push({ propertyId: p.id, label });
    }
    if (toCreate.length) {
      await prisma.unit.createMany({ data: toCreate, skipDuplicates: true });
      createdTotal += toCreate.length;
    }
  }

  console.log(
    `[backfillUnits] Done. Created ${createdTotal} unit(s) across ${properties.length} propert(ies).`
  );
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error("[backfillUnits] error:", e);
    process.exit(1);
  });
