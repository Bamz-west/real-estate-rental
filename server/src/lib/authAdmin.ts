import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { AdminRole } from "@prisma/client";
import { randomBytes } from "crypto";
import { prisma } from "./prisma";

// ─── SUPABASE AUTH ADMIN CLIENT ─────────────────────────────
// Server-side identity management through the Supabase Auth admin API.
// Used by:
//   * Bootstrap script (creating first SuperAdmins)
//   * Admin invitation flow (creating invited admins)
//   * Admin offboarding (disable, role sync, force sign-out)
//
// Requires SUPABASE_URL + SUPABASE_SECRET_KEY (legacy name SUPABASE_SERVICE_ROLE_KEY
// is also accepted). The secret key
// bypasses every Supabase access rule: it must only ever live in the server
// environment, never in the client bundle or a NEXT_PUBLIC_* variable.
//
// Email lookups and session revocation read the `auth` schema directly
// through Prisma. This relies on the app database being the same Supabase
// project as the auth service (true for this deployment) and on DATABASE_URL
// connecting as the `postgres` role.
//
// Authorization never depends on anything stored here beyond `app_metadata.role`
// = "admin": the admin tier (SuperAdmin/Ops/…) and active flag are read from the
// Admin table on every admin request. `app_metadata.admin_role` is mirrored for
// visibility only.

let _client: SupabaseClient | null = null;
function getClient(): SupabaseClient {
  if (!_client) {
    const url = process.env.SUPABASE_URL;
    const key =
      process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be set");
    }
    _client = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return _client;
}

// ~100 years: Supabase has no "disabled" flag; a ban is the equivalent.
const DISABLED_BAN = "876000h";

async function requireUserId(email: string): Promise<string> {
  const user = await getUserByEmail(email);
  if (!user) throw new Error(`No auth user for ${email}`);
  return user.sub;
}

// ─── USER CREATION ──────────────────────────────────────────

export interface CreateAdminParams {
  email: string;
  name: string;
  role: AdminRole;
  temporaryPassword?: string;
}

export async function createAdminUser(params: CreateAdminParams): Promise<{ authUserId: string }> {
  const { data, error } = await getClient().auth.admin.createUser({
    email: params.email,
    password: params.temporaryPassword ?? randomBytes(24).toString("base64url"),
    email_confirm: true, // we send our own invite email
    user_metadata: { name: params.name },
    app_metadata: { role: "admin", admin_role: params.role },
  });
  if (error || !data.user) {
    throw new Error(`Supabase createUser failed: ${error?.message ?? "no user returned"}`);
  }
  // Field name kept as `authUserId` so callers storing it into the
  // `authId` columns don't change; it is the Supabase user id.
  return { authUserId: data.user.id };
}

// `permanent` is accepted for call-site compatibility; Supabase has no
// temporary-password state, so every password set here is permanent.
export async function setUserPassword(args: {
  email: string;
  password: string;
  permanent: boolean;
}): Promise<void> {
  const id = await requireUserId(args.email);
  const { error } = await getClient().auth.admin.updateUserById(id, { password: args.password });
  if (error) throw new Error(`Supabase password update failed: ${error.message}`);
}

// ─── ROLE MANAGEMENT ────────────────────────────────────────

async function setAdminRoleClaim(email: string, adminRole: string | null): Promise<void> {
  const id = await requireUserId(email);
  const { data, error: getErr } = await getClient().auth.admin.getUserById(id);
  if (getErr || !data.user) throw new Error(`Supabase getUser failed: ${getErr?.message}`);
  const appMetadata = { ...(data.user.app_metadata ?? {}), admin_role: adminRole };
  const { error } = await getClient().auth.admin.updateUserById(id, { app_metadata: appMetadata });
  if (error) throw new Error(`Supabase role update failed: ${error.message}`);
}

export async function addUserToGroup(args: { email: string; group: string }): Promise<void> {
  await setAdminRoleClaim(args.email, args.group);
}

export async function removeUserFromGroup(args: { email: string; group: string }): Promise<void> {
  const groups = await listUserGroups(args.email);
  if (groups.includes(args.group)) await setAdminRoleClaim(args.email, null);
}

export async function listUserGroups(email: string): Promise<string[]> {
  const id = await requireUserId(email);
  const { data, error } = await getClient().auth.admin.getUserById(id);
  if (error || !data.user) throw new Error(`Supabase getUser failed: ${error?.message}`);
  const adminRole = data.user.app_metadata?.admin_role;
  return typeof adminRole === "string" ? [adminRole] : [];
}

// ─── OFFBOARDING ────────────────────────────────────────────

export async function disableUser(email: string): Promise<void> {
  const id = await requireUserId(email);
  const { error } = await getClient().auth.admin.updateUserById(id, { ban_duration: DISABLED_BAN });
  if (error) throw new Error(`Supabase disable failed: ${error.message}`);
}

export async function enableUser(email: string): Promise<void> {
  const id = await requireUserId(email);
  const { error } = await getClient().auth.admin.updateUserById(id, { ban_duration: "none" });
  if (error) throw new Error(`Supabase enable failed: ${error.message}`);
}

// Revokes every session so no refresh token can mint new access tokens.
// (A ban from disableUser already blocks refreshes; this also covers sign-out
// without a ban.) Access tokens already issued stay valid until they expire
// (1h by default); admin routes check Admin.isActive in the database on every
// request, which closes that gap.
export async function globalSignOut(email: string): Promise<void> {
  const id = await requireUserId(email);
  await prisma.$executeRaw`DELETE FROM auth.sessions WHERE user_id = ${id}::uuid`;
}

// ─── LOOKUP ─────────────────────────────────────────────────

export async function getUserByEmail(email: string): Promise<{
  sub: string;
  email: string;
  enabled: boolean;
  status: string;
} | null> {
  let rows;
  try {
    rows = await queryAuthUserByEmail(email);
  } catch (err) {
    // The DB role can't read the auth schema (e.g. the app database is not
    // the Supabase project's). Fall back to the admin API.
    console.warn("[authAdmin] auth.users lookup failed, using admin API:", (err as Error).message);
    return getUserByEmailViaApi(email);
  }
  const row = rows[0];
  if (!row) return null;
  const banned = !!row.banned_until && row.banned_until.getTime() > Date.now();
  return {
    sub: row.id,
    email: row.email,
    enabled: !banned,
    status: row.email_confirmed_at ? "CONFIRMED" : "UNCONFIRMED",
  };
}

function queryAuthUserByEmail(email: string) {
  return prisma.$queryRaw<
    { id: string; email: string; banned_until: Date | null; email_confirmed_at: Date | null }[]
  >`SELECT id::text AS id, email, banned_until, email_confirmed_at
      FROM auth.users
     WHERE lower(email) = lower(${email})
     LIMIT 1`;
}

// Pages through all users. Fine at demo scale; the SQL path above is the
// normal route.
async function getUserByEmailViaApi(email: string) {
  const target = email.toLowerCase();
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await getClient().auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Supabase listUsers failed: ${error.message}`);
    const hit = data.users.find((u) => (u.email ?? "").toLowerCase() === target);
    if (hit) {
      const bannedUntil = (hit as { banned_until?: string }).banned_until;
      const banned = !!bannedUntil && new Date(bannedUntil).getTime() > Date.now();
      return {
        sub: hit.id,
        email: hit.email ?? email,
        enabled: !banned,
        status: hit.email_confirmed_at ? "CONFIRMED" : "UNCONFIRMED",
      };
    }
    if (data.users.length < 1000) break;
  }
  return null;
}

export async function findUsersByEmail(email: string): Promise<{ sub: string; email: string }[]> {
  const user = await getUserByEmail(email);
  return user ? [{ sub: user.sub, email: user.email }] : [];
}
