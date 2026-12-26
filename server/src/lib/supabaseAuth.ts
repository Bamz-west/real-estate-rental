import { createRemoteJWKSet, jwtVerify, JWTPayload } from "jose";

// ─── SUPABASE ACCESS-TOKEN VERIFICATION ─────────────────────
// Every authenticated request (REST + socket.io) carries a Supabase access
// token. We verify it locally — no network round-trip per request:
//
//   * Projects on asymmetric signing keys (the default for new projects):
//     verified against the project's public JWKS, fetched once and cached.
//   * Legacy projects on the shared HS256 secret: set SUPABASE_JWT_SECRET and
//     it is used instead.
//
// ROLE SOURCE — SECURITY: the role is read from `app_metadata.role`, which only
// the service role (server / DB trigger) can write. NEVER read it from
// `user_metadata`: any signed-in user can rewrite their own user_metadata from
// the browser and would be able to promote themselves to manager or admin.
// The sign-up trigger (server/supabase/auth-setup.sql) copies the role a user
// picked at sign-up into app_metadata, limited to tenant/manager/landlord.

export interface VerifiedUser {
  id: string;
  role: string;
  email?: string;
}

let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

function supabaseUrl(): string {
  const url = process.env.SUPABASE_URL;
  if (!url) throw new Error("SUPABASE_URL is not set");
  return url.replace(/\/+$/, "");
}

export async function verifyAccessToken(token: string): Promise<VerifiedUser> {
  const issuer = `${supabaseUrl()}/auth/v1`;
  const options = { issuer, audience: "authenticated" };

  let payload: JWTPayload;
  const secret = process.env.SUPABASE_JWT_SECRET;
  if (secret) {
    ({ payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      ...options,
      algorithms: ["HS256"],
    }));
  } else {
    if (!jwks) {
      jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
    }
    ({ payload } = await jwtVerify(token, jwks, options));
  }

  if (!payload.sub) throw new Error("token missing sub");

  const appMeta = (payload.app_metadata ?? {}) as Record<string, unknown>;
  const role = typeof appMeta.role === "string" ? appMeta.role : "";

  return {
    id: payload.sub,
    role,
    email: typeof payload.email === "string" ? payload.email : undefined,
  };
}
