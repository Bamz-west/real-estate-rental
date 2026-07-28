/**
 * auditListingCoordinates — READ-ONLY location-quality audit.
 *
 * Search is proximity-based: the radius filter and nearest-first ordering both
 * run off Location.coordinates. A listing whose geocode failed sits at (0, 0) —
 * in the Gulf of Guinea, ~600km off Lagos — and is therefore invisible to every
 * located search, no matter how well it matches the filters. Listings dropped
 * on a city centroid instead of their real street are a milder version of the
 * same problem: they rank against the wrong neighbourhood.
 *
 * This script MUTATES NOTHING. Fixing a listing means re-geocoding its address,
 * which needs a human to confirm the corrected point is actually right.
 *
 *   Run:  npx tsx src/scripts/auditListingCoordinates.ts
 */
import { prisma } from "../lib/prisma";
import { CITY_CENTROIDS, isPlausibleNigerianCoordinate } from "../lib/cityCentroids";

interface Row {
  id: number;
  name: string;
  status: string;
  address: string;
  city: string;
  longitude: number;
  latitude: number;
}

async function main() {
  const rows = await prisma.$queryRaw<Row[]>`
    SELECT
      p.id, p.name, p.status::text as status,
      l.address, l.city,
      ST_X(l.coordinates::geometry) as longitude,
      ST_Y(l.coordinates::geometry) as latitude
    FROM "Property" p
    JOIN "Location" l ON p."locationId" = l.id
    ORDER BY p.id
  `;

  const offMap: Row[] = [];
  const onCentroid: Row[] = [];

  for (const row of rows) {
    if (!isPlausibleNigerianCoordinate(row.longitude, row.latitude)) {
      offMap.push(row);
      continue;
    }
    const centroid = CITY_CENTROIDS[row.city?.trim().toLowerCase() ?? ""];
    // Within ~100m of the city centroid means the street-level geocode failed
    // and something fell back to the city as a whole.
    if (
      centroid &&
      Math.abs(centroid.longitude - row.longitude) < 0.001 &&
      Math.abs(centroid.latitude - row.latitude) < 0.001
    ) {
      onCentroid.push(row);
    }
  }

  console.log(`Scanned ${rows.length} listings.\n`);

  const report = (label: string, list: Row[], note: string) => {
    console.log(`${label}: ${list.length}`);
    if (list.length === 0) return;
    console.log(`  ${note}`);
    for (const r of list) {
      console.log(
        `  #${r.id} [${r.status}] ${r.name} — ${r.address}, ${r.city} ` +
          `(${r.longitude.toFixed(5)}, ${r.latitude.toFixed(5)})`
      );
    }
    console.log("");
  };

  report(
    "Off the map",
    offMap,
    "Unreachable by any location search. Re-geocode these first."
  );
  report(
    "Pinned to city centroid",
    onCentroid,
    "Findable, but ranked against the city centre rather than their street."
  );

  if (offMap.length === 0 && onCentroid.length === 0) {
    console.log("No coordinate problems found.");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
