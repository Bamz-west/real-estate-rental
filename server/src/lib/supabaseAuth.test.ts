import { describe, it, expect, beforeAll } from "vitest";
import { SignJWT } from "jose";
import { verifyAccessToken } from "./supabaseAuth";

const URL_ = "https://testproj.supabase.co";
const SECRET = "test-secret-that-is-at-least-32-characters-long";
const key = new TextEncoder().encode(SECRET);

async function token(
  claims: Record<string, unknown>,
  opts: { iss?: string; aud?: string; exp?: string; secret?: Uint8Array; sub?: string | null } = {}
): Promise<string> {
  const jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(opts.iss ?? `${URL_}/auth/v1`)
    .setAudience(opts.aud ?? "authenticated")
    .setIssuedAt()
    .setExpirationTime(opts.exp ?? "1h");
  if (opts.sub !== null) jwt.setSubject(opts.sub ?? "11111111-1111-1111-1111-111111111111");
  return jwt.sign(opts.secret ?? key);
}

describe("verifyAccessToken (HS256 projects)", () => {
  beforeAll(() => {
    process.env.SUPABASE_URL = URL_;
    process.env.SUPABASE_JWT_SECRET = SECRET;
  });

  it("returns id and role from app_metadata", async () => {
    const t = await token({ app_metadata: { role: "landlord" }, email: "a@b.co" });
    await expect(verifyAccessToken(t)).resolves.toEqual({
      id: "11111111-1111-1111-1111-111111111111",
      role: "landlord",
      email: "a@b.co",
    });
  });

  it("ignores a role in user-editable user_metadata", async () => {
    const t = await token({ user_metadata: { role: "admin" }, app_metadata: {} });
    expect((await verifyAccessToken(t)).role).toBe("");
  });

  it("does not use the Postgres `role` claim as the app role", async () => {
    const t = await token({ role: "authenticated", app_metadata: { role: "tenant" } });
    expect((await verifyAccessToken(t)).role).toBe("tenant");
  });

  it("rejects a token signed with another secret", async () => {
    const t = await token(
      { app_metadata: { role: "admin" } },
      { secret: new TextEncoder().encode("another-secret-that-is-at-least-32-chars") }
    );
    await expect(verifyAccessToken(t)).rejects.toThrow();
  });

  it("rejects a token from another project", async () => {
    const t = await token({ app_metadata: { role: "admin" } }, { iss: "https://evil.supabase.co/auth/v1" });
    await expect(verifyAccessToken(t)).rejects.toThrow();
  });

  it("rejects an anon-key style token (wrong audience)", async () => {
    const t = await token({ app_metadata: { role: "admin" } }, { aud: "anon" });
    await expect(verifyAccessToken(t)).rejects.toThrow();
  });

  it("rejects an expired token", async () => {
    const t = await token({ app_metadata: { role: "tenant" } }, { exp: "-1m" });
    await expect(verifyAccessToken(t)).rejects.toThrow();
  });

  it("rejects a token without a subject", async () => {
    const t = await token({ app_metadata: { role: "tenant" } }, { sub: null });
    await expect(verifyAccessToken(t)).rejects.toThrow();
  });
});
