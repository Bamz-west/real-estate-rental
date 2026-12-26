/* eslint-disable no-console */
// ═══════════════════════════════════════════════════════════════════════════
// ADMIN RE-LINK / REPAIR SCRIPT
// ───────────────────────────────────────────────────────────────────────────
// Companion to bootstrap-super-admin.ts. Where the bootstrap script CREATES a
// brand-new Supabase auth user + Admin row + TOTP enrollment (and refuses to
// run once an active SuperAdmin exists), this script only fixes the link
// between an EXISTING Supabase auth user and its Admin row in the DB.
//
// WHEN TO USE
//   `GET /admin/me/:authId` returns 404 "Admin not found" even though the
//   account can sign in with Supabase. That means the signed-in user's
//   Supabase user id has no matching Admin row in *this* database. Typical
//   causes:
//     * the auth user was deleted & recreated → new id, stale Admin.authId
//     * bootstrap ran against a different DB than the one this API talks to
//
// WHAT IT DOES
//   Upserts an Admin row so that `authId` = the real user id you pass in
//   (Supabase dashboard → Authentication → Users → the user's UID).
//   - Matches an existing row by authId first, then by email (to re-point a
//     stale authId onto the real user id).
//   - Does NOT touch Supabase Auth and does NOT create/rotate MFA. The auth
//     user must already exist.
//
// ENV — run it against the DB you want to repair. This uses `dotenv/config`
// which loads `.env`; pass DATABASE_URL explicitly to target another DB.
//
// USAGE (from server/):
//   DATABASE_URL="<session pooler URI>" \
//     npx ts-node scripts/relink-admin.ts \
//       --authId=<supabase user UID> \
//       --email=fabamiseadeolu@gmail.com \
//       --name="Adeolu" \
//       --role=SuperAdmin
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
  const authId = args.authId?.trim();
  const email = args.email?.trim().toLowerCase();
  const name = args.name?.trim() || "Admin";
  const role = (args.role?.trim() || "SuperAdmin") as AdminRole;

  if (!authId || !email) {
    console.error(
      'Missing required args.\nUsage: npx ts-node scripts/relink-admin.ts ' +
        '--authId=<sub> --email=<email> --name="Name" --role=SuperAdmin'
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
    (await prisma.admin.findUnique({ where: { authId } })) ??
    (await prisma.admin.findUnique({ where: { email } }));

  let result;
  let mode: "created" | "updated";
  if (existing) {
    const before = { ...existing };
    result = await prisma.admin.update({
      where: { id: existing.id },
      data: { authId, email, name, role, isActive: true },
    });
    mode = "updated";
    console.log(
      `✅ Updated Admin #${result.id}: authId ${before.authId} → ${result.authId}, ` +
        `email=${result.email}, role=${result.role}, isActive=${result.isActive}`
    );
  } else {
    result = await prisma.admin.create({
      data: { authId, email, name, role, isActive: true },
    });
    mode = "created";
    console.log(
      `✅ Created Admin #${result.id}: authId=${result.authId}, email=${result.email}, role=${result.role}`
    );
  }

  await recordAudit({
    action: "system.admin.relink",
    entityType: "Admin",
    entityId: authId,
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
