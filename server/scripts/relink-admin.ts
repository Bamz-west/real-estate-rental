/* eslint-disable no-console */
// ═══════════════════════════════════════════════════════════════════════════
// ADMIN RE-LINK / REPAIR SCRIPT
// ───────────────────────────────────────────────────────────────────────────
// Companion to bootstrap-super-admin.ts. Where the bootstrap script CREATES a
// brand-new Cognito user + Admin row + TOTP enrollment (and refuses to run once
// an active SuperAdmin exists), this script only fixes the link between an
// EXISTING Cognito user and its Admin row in the DB.
//
// WHEN TO USE
//   `GET /admin/me/:cognitoId` returns 404 "Admin not found" even though the
//   account can authenticate against Cognito. That means the signed-in user's
//   Cognito `sub` has no matching Admin row in *this* database. Typical causes:
//     * the Cognito user was deleted & recreated → new sub, stale Admin.cognitoId
//     * bootstrap ran against a different DB than the one this API talks to
//     * only the seed placeholder admins (adm-cog-00x) exist in this DB
//
// WHAT IT DOES
//   Upserts an Admin row so that `cognitoId` = the real sub you pass in.
//   - Matches an existing row by cognitoId first, then by email (to re-point a
//     stale/placeholder cognitoId onto the real sub).
//   - Does NOT touch Cognito and does NOT create/rotate MFA. The Cognito user
//     must already exist (it does — that's how you got the sub).
//
// ENV — run it against the DB you want to repair. This uses `dotenv/config`
// which loads `.env`, so on the EC2 box pass the correct per-env file explicitly
// (pm2 uses .env.production / .env.development, NOT .env). Examples below.
//
// USAGE (from server/):
//   # DEV database (realestate_dev):
//   DATABASE_URL="postgresql://.../realestate_dev?schema=public" \
//     npx ts-node scripts/relink-admin.ts \
//       --cognitoId=04089418-3041-706d-6cc0-79e96d7a9ee1 \
//       --email=fabamiseadeolu@gmail.com \
//       --name="Adeolu" \
//       --role=SuperAdmin
//
//   # PROD database (realestate): same command, prod DATABASE_URL.
//
//   role defaults to SuperAdmin. Valid: SuperAdmin | Admin | SupportAdmin |
//   FinanceAdmin | PropertyOps.
// ═══════════════════════════════════════════════════════════════════════════

import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { AdminRole } from "@prisma/client";
import { recordAudit } from "../src/lib/audit";

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of argv) {
    const m = raw.match(/^--([^=]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cognitoId = args.cognitoId?.trim();
  const email = args.email?.trim().toLowerCase();
  const name = args.name?.trim() || "Admin";
  const role = (args.role?.trim() || "SuperAdmin") as AdminRole;

  if (!cognitoId || !email) {
    console.error(
      'Missing required args.\nUsage: npx ts-node scripts/relink-admin.ts ' +
        '--cognitoId=<sub> --email=<email> --name="Name" --role=SuperAdmin'
    );
    process.exit(1);
  }
  if (!Object.values(AdminRole).includes(role)) {
    console.error(`Invalid role "${role}". Valid: ${Object.values(AdminRole).join(", ")}`);
    process.exit(1);
  }

  // Safety: surface which DB we're about to touch so a wrong DATABASE_URL is
  // obvious before anything is written.
  const dbHint = (process.env.DATABASE_URL || "").replace(/:[^:@/]+@/, ":***@");
  console.log(`Target DB: ${dbHint || "(DATABASE_URL unset!)"}`);

  const existing =
    (await prisma.admin.findUnique({ where: { cognitoId } })) ??
    (await prisma.admin.findUnique({ where: { email } }));

  let result;
  let mode: "created" | "updated";
  if (existing) {
    const before = { ...existing };
    result = await prisma.admin.update({
      where: { id: existing.id },
      data: { cognitoId, email, name, role, isActive: true },
    });
    mode = "updated";
    console.log(
      `✅ Updated Admin #${result.id}: cognitoId ${before.cognitoId} → ${result.cognitoId}, ` +
        `email=${result.email}, role=${result.role}, isActive=${result.isActive}`
    );
  } else {
    result = await prisma.admin.create({
      data: { cognitoId, email, name, role, isActive: true },
    });
    mode = "created";
    console.log(
      `✅ Created Admin #${result.id}: cognitoId=${result.cognitoId}, email=${result.email}, role=${result.role}`
    );
  }

  await recordAudit({
    action: "system.admin.relink",
    entityType: "Admin",
    entityId: cognitoId,
    after: { email, name, role, mode },
    metadata: { runner: "relink-admin.ts", mode },
    actor: { actorType: "System", actorId: "relink-script" },
  });

  console.log(
    "\nNote: this does not create or reset MFA. If the account has no UserMfa " +
      "row it will be routed through in-line TOTP enrollment on next admin login."
  );
}

main()
  .catch((err) => {
    console.error("\n❌ Re-link failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
