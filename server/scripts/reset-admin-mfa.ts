/* eslint-disable no-console */
// ═══════════════════════════════════════════════════════════════════════════
// ADMIN MFA BREAK-GLASS RESET
// ───────────────────────────────────────────────────────────────────────────
// Recovers an admin who has lost BOTH their authenticator app AND their backup
// codes. Normal MFA teardown (`POST /mfa/disable`) requires a *fresh* MFA
// verification — impossible if you can't produce a code — so this is the
// operator-only escape hatch.
//
// WHAT IT DOES
//   Sets UserMfa.enabled = false for the given admin (matched by cognitoId or
//   email). It does NOT delete the row and does NOT touch Cognito or the Admin
//   row. On the admin's next login, `GET /mfa/status` reports not-enrolled, so
//   the admin-login page routes them through fresh in-line TOTP enrollment,
//   which upserts a brand-new secret + backup codes (see enrollTotp).
//
// WHAT IT DOES NOT DO
//   * If they still have backup codes, DON'T use this — just enter a backup
//     code at the login MFA prompt (`POST /mfa/verify` accepts backup codes).
//   * It does not reset the password. Use Cognito for that if also needed.
//
// ENV — run against the DB whose admin you're recovering. Uses `dotenv/config`
// (loads `.env`), so on the EC2 box pass the correct DATABASE_URL explicitly
// (pm2 uses .env.production / .env.development, NOT .env).
//
// USAGE (from server/):
//   DATABASE_URL="<DB URL>" \
//     npx ts-node scripts/reset-admin-mfa.ts --email=fabamiseadeolu@gmail.com
//   # or: --cognitoId=<sub>
// ═══════════════════════════════════════════════════════════════════════════

import "dotenv/config";
import { prisma } from "../src/lib/prisma";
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

  if (!cognitoId && !email) {
    console.error(
      "Provide --cognitoId=<sub> or --email=<email>.\n" +
        "Usage: npx ts-node scripts/reset-admin-mfa.ts --email=you@example.com"
    );
    process.exit(1);
  }

  const dbHint = (process.env.DATABASE_URL || "").replace(/:[^:@/]+@/, ":***@");
  console.log(`Target DB: ${dbHint || "(DATABASE_URL unset!)"}`);

  // Resolve the admin so we log against the right cognitoId and confirm the
  // account actually exists before flipping anything.
  const admin = cognitoId
    ? await prisma.admin.findUnique({ where: { cognitoId } })
    : await prisma.admin.findUnique({ where: { email: email! } });

  if (!admin) {
    console.error(
      `No Admin found for ${cognitoId ? `cognitoId=${cognitoId}` : `email=${email}`}. ` +
        "Nothing to reset. (If the Admin row itself is missing, use relink-admin.ts.)"
    );
    process.exit(1);
  }

  const mfa = await prisma.userMfa.findUnique({ where: { userCognitoId: admin.cognitoId } });
  if (!mfa) {
    console.log(
      `No UserMfa row for ${admin.email} — MFA is already not enrolled. ` +
        "Next admin login will go straight to in-line enrollment. Nothing to do."
    );
    return;
  }

  await prisma.userMfa.update({
    where: { userCognitoId: admin.cognitoId },
    data: { enabled: false },
  });

  await recordAudit({
    action: "system.admin.mfa_break_glass_reset",
    entityType: "Admin",
    entityId: admin.cognitoId,
    after: { email: admin.email, mfaEnabled: false },
    metadata: { runner: "reset-admin-mfa.ts" },
    actor: { actorType: "System", actorId: "reset-mfa-script" },
  });

  console.log(
    `✅ MFA disabled for ${admin.email} (cognitoId=${admin.cognitoId}).\n` +
      "   → Have them log in at the admin portal; they'll be walked through fresh\n" +
      "     authenticator enrollment and issued NEW backup codes (save them)."
  );
}

main()
  .catch((err) => {
    console.error("\n❌ MFA reset failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
