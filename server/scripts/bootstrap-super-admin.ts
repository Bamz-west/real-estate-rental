/* eslint-disable no-console */
// ═══════════════════════════════════════════════════════════════════════════
// SUPER-ADMIN BOOTSTRAP SCRIPT
// ───────────────────────────────────────────────────────────────────────────
// Creates the FIRST one or two SuperAdmin accounts on a fresh deployment.
// This is a one-shot operation — once `.bootstrap_complete` exists in the
// project root the script refuses to run again. Subsequent admins are created
// through the in-app invitation flow, which itself requires a SuperAdmin and
// fresh MFA.
//
// USAGE (on the API host, or locally against the hosted DB):
//   1. Pre-set env vars:
//        DATABASE_URL=...
//        SUPABASE_URL=https://<project-ref>.supabase.co
//        SUPABASE_SECRET_KEY=<secret key>
//        MFA_ENCRYPTION_KEY=<64-char hex>
//        BOOTSTRAP_SECRET=<long random string set on the API host>
//        SES_FROM_EMAIL=noreply@havyn.homes    (optional — invite email)
//
//   2. From server/ run:
//        BOOTSTRAP_SECRET=$BOOTSTRAP_SECRET \
//          npx ts-node scripts/bootstrap-super-admin.ts
//
//   3. The script will prompt twice (once per SuperAdmin) for:
//        - email
//        - full name
//        - temporary password (will be set as Permanent so the user can log
//          in directly — they should change it after first login)
//
//   4. After each enrollment, the script prints the TOTP QR data URL and the
//        8 backup codes. SAVE THE BACKUP CODES IMMEDIATELY. They cannot be
//        retrieved later.
//
//   5. When the configured count have been provisioned, `.bootstrap_complete`
//        is written to the project root.
//
// SAFETY:
//   * Refuses to run if `.bootstrap_complete` exists.
//   * Refuses to run if BOOTSTRAP_SECRET is unset or shorter than 32 chars.
//   * Refuses to run if there is already an active SuperAdmin in the DB.
//   * Writes a `system.bootstrap.first_super_admin` audit row per admin.
// ═══════════════════════════════════════════════════════════════════════════

import "dotenv/config";
import * as fs from "fs";
import * as path from "path";
import * as readline from "readline";
import { prisma } from "../src/lib/prisma";
import { createAdminUser, setUserPassword } from "../src/lib/authAdmin";
import { enrollTotp } from "../src/lib/totp";
import { recordAudit } from "../src/lib/audit";

// Per-environment lock so the same source tree can be bootstrapped for both
// `havyn-api-dev` (dev database/auth project) and `havyn-api-prod` independently.
const ENV = process.env.NODE_ENV || "production";
const LOCK_FILE = path.resolve(__dirname, "..", "..", `.bootstrap_complete.${ENV}`);
// Legacy single-file lock from the original (prod-only) flow. Treated as a
// prod lock for back-compat — never blocks a dev run.
const LEGACY_LOCK_FILE = path.resolve(__dirname, "..", "..", ".bootstrap_complete");

// Default 2 (prod needs four-eyes pairing); override with BOOTSTRAP_ADMIN_COUNT
// for dev where a single admin is often enough.
const REQUIRED_SUPERADMIN_COUNT = Math.max(
  1,
  Number(process.env.BOOTSTRAP_ADMIN_COUNT) || 2
);

// Day-one SuperAdmin emails per FINANCIAL_AND_ADMIN_BUILD_PLAN.md §8.
// The script will pre-fill these as suggestions but lets the operator confirm.
const EXPECTED_EMAILS = ["fabamiseadeolu@gmail.com", "deolubamise@gmail.com"];

function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function exitWith(message: string, code = 1): never {
  console.error(`\n❌ ${message}\n`);
  process.exit(code);
}

async function preflight(): Promise<void> {
  if (fs.existsSync(LOCK_FILE)) {
    exitWith(
      `Bootstrap lock file already exists at ${LOCK_FILE}. ` +
        `Bootstrap has already run for NODE_ENV=${ENV} on this deployment. ` +
        `Create additional admins through the in-app invitation flow.`
    );
  }
  if (ENV === "production" && fs.existsSync(LEGACY_LOCK_FILE)) {
    exitWith(
      `Legacy bootstrap lock file exists at ${LEGACY_LOCK_FILE}. ` +
        `Production has already been bootstrapped. ` +
        `Create additional admins through the in-app invitation flow.`
    );
  }

  const secret = process.env.BOOTSTRAP_SECRET ?? "";
  if (secret.length < 32) {
    exitWith(
      `BOOTSTRAP_SECRET env var must be set and at least 32 chars. ` +
        `Generate one with: openssl rand -hex 32`
    );
  }

  if (!process.env.SUPABASE_URL) {
    exitWith("SUPABASE_URL is not set");
  }
  if (!process.env.SUPABASE_SECRET_KEY && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    exitWith("SUPABASE_SECRET_KEY is not set");
  }
  if (!process.env.MFA_ENCRYPTION_KEY) {
    exitWith("MFA_ENCRYPTION_KEY is not set");
  }

  const existing = await prisma.admin.count({
    where: { role: "SuperAdmin", isActive: true },
  });
  if (existing > 0) {
    exitWith(
      `There are already ${existing} active SuperAdmin(s) in the database. ` +
        `Refusing to run bootstrap. Use the invitation flow instead.`
    );
  }
}

async function bootstrapOne(index: number): Promise<void> {
  console.log("\n" + "═".repeat(72));
  console.log(`  SUPERADMIN ${index + 1} of ${REQUIRED_SUPERADMIN_COUNT}`);
  console.log("═".repeat(72));

  const suggestedEmail = EXPECTED_EMAILS[index] ?? "";
  const emailPrompt = suggestedEmail
    ? `Email [${suggestedEmail}]: `
    : "Email: ";
  const emailRaw = await prompt(emailPrompt);
  const email = (emailRaw || suggestedEmail).toLowerCase();
  if (!email || !email.includes("@")) {
    exitWith("Invalid email");
  }

  const name = await prompt("Full name: ");
  if (!name) exitWith("Name is required");

  const tempPassword = await prompt(
    "Temporary password (min 12 chars, must include upper/lower/digit/symbol): "
  );
  if (tempPassword.length < 12) {
    exitWith("Password must be at least 12 characters");
  }

  // Already-exists guard — if rerunning after partial failure, abort with
  // guidance rather than creating duplicate auth users.
  const existingAdmin = await prisma.admin.findUnique({ where: { email } });
  if (existingAdmin) {
    exitWith(
      `An Admin record already exists for ${email}. ` +
        `If a previous bootstrap partially completed, manually clean up ` +
        `the Supabase auth user + the Admin row + the UserMfa row before retrying.`
    );
  }

  console.log("\n→ Creating Supabase auth user...");
  const { authUserId } = await createAdminUser({
    email,
    name,
    role: "SuperAdmin",
    temporaryPassword: tempPassword,
  });
  console.log(`  ✓ Auth user created (id: ${authUserId})`);

  // Mark the temporary password as Permanent so the operator can log straight
  // in. They should rotate it after first login.
  await setUserPassword({ email, password: tempPassword, permanent: true });
  console.log("  ✓ Password set as permanent (rotate it after first login)");

  console.log("→ Creating Admin row in DB...");
  await prisma.admin.create({
    data: {
      authId: authUserId,
      email,
      name,
      role: "SuperAdmin",
      isActive: true,
    },
  });
  console.log("  ✓ Admin row created");

  console.log("→ Enrolling TOTP for the new SuperAdmin...");
  const enrollment = await enrollTotp({
    userAuthId: authUserId,
    userType: "admin",
    email,
  });
  console.log("  ✓ TOTP enrolled\n");

  console.log("─".repeat(72));
  console.log("  TOTP SECRET (manual entry into authenticator app):");
  console.log(`    ${enrollment.secret}`);
  console.log("");
  console.log("  TOTP otpauth URL:");
  console.log(`    ${enrollment.otpauthUrl}`);
  console.log("");
  console.log("  QR code (data URL — paste into a browser to render):");
  console.log(`    ${enrollment.qrCodeDataUrl}`);
  console.log("");
  console.log("  ⚠️  BACKUP CODES — SAVE THESE NOW. They cannot be retrieved later.");
  enrollment.backupCodes.forEach((c, i) => {
    console.log(`    ${(i + 1).toString().padStart(2, " ")}. ${c}`);
  });
  console.log("─".repeat(72));

  await recordAudit({
    action: "system.bootstrap.first_super_admin",
    entityType: "Admin",
    entityId: authUserId,
    after: { email, name, role: "SuperAdmin" },
    metadata: { bootstrapRunIndex: index + 1, runner: "bootstrap-super-admin.ts" },
    actor: { actorType: "System", actorId: "bootstrap-script" },
  });
  console.log(`  ✓ Audit log entry written: system.bootstrap.first_super_admin\n`);

  // Pause so the operator can scan the QR / save backup codes before the
  // next iteration's output scrolls them off-screen.
  await prompt("Press ENTER once you've saved the secret + backup codes...");
}

async function main() {
  console.log("\n" + "═".repeat(72));
  console.log(`  HAVYN — SuperAdmin Bootstrap  (NODE_ENV=${ENV})`);
  console.log("═".repeat(72));
  console.log(
    `  Will provision ${REQUIRED_SUPERADMIN_COUNT} SuperAdmin(s). Lock file: ${LOCK_FILE}`
  );

  await preflight();

  for (let i = 0; i < REQUIRED_SUPERADMIN_COUNT; i++) {
    await bootstrapOne(i);
  }

  fs.writeFileSync(
    LOCK_FILE,
    [
      `# Havyn bootstrap completed at ${new Date().toISOString()}`,
      `# NODE_ENV=${ENV}`,
      `# Created ${REQUIRED_SUPERADMIN_COUNT} SuperAdmin(s).`,
      `# Subsequent admins must be created via the in-app invitation flow.`,
      "",
    ].join("\n")
  );
  console.log(`\n✓ Wrote lock file: ${LOCK_FILE}`);
  console.log(`✓ Bootstrap complete. ${REQUIRED_SUPERADMIN_COUNT} SuperAdmin(s) provisioned.\n`);
  console.log("Next steps:");
  console.log("  1. Each SuperAdmin should log in and confirm MFA via /mfa/verify.");
  console.log("  2. Rotate temporary passwords.");
  console.log("  3. Use the in-app invitation flow to onboard the rest of the team.\n");

  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error("\n❌ Bootstrap failed:", err);
  await prisma.$disconnect();
  process.exit(1);
});
