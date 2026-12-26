"use client";

import { useEffect, useState } from "react";
import { createClient, Session, User } from "@supabase/supabase-js";

// ─── SUPABASE AUTH (client) ─────────────────────────────────
// The single place the browser talks to the auth service. Everything else
// imports from here, so swapping providers again would touch one file.
//
// Uses only the public anon/publishable key. The service-role key lives on
// the API server and must never appear in a NEXT_PUBLIC_* variable.
//
// The access token is sent to the Havyn API as `Authorization: Bearer …`; the
// API verifies it and reads the role from app_metadata.role.

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "http://localhost:54321",
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "public-anon-key-not-set",
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // Sign-in is email + password / email codes only: no OAuth redirects
      // to parse out of the URL.
      detectSessionInUrl: false,
    },
  }
);

// Same shape the app used for `authUser.authInfo` (userId is read in many
// places), so call sites don't change. userId is the Supabase user id, which
// is what the database's `authId` columns now hold.
export interface AuthUser {
  userId: string;
  username: string;
}

export type UserRole = "tenant" | "manager" | "landlord" | "admin";

export interface AuthSessionInfo {
  accessToken: string;
  user: AuthUser;
  role: string;
  email: string;
  name: string;
  phoneNumber: string;
}

function toSessionInfo(session: Session): AuthSessionInfo {
  const u: User = session.user;
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (u.app_metadata ?? {}) as Record<string, unknown>;
  return {
    accessToken: session.access_token,
    user: { userId: u.id, username: u.email ?? u.id },
    // app_metadata is server-controlled; never trust user_metadata for role.
    role: typeof appMeta.role === "string" ? appMeta.role : "",
    email: u.email ?? "",
    name: typeof meta.name === "string" ? meta.name : "",
    phoneNumber: typeof meta.phone_number === "string" ? meta.phone_number : "",
  };
}

// Current session, refreshed if the access token is near expiry. Returns
// null when signed out.
export async function getAuthSession(): Promise<AuthSessionInfo | null> {
  const { data } = await supabase.auth.getSession();
  return data.session ? toSessionInfo(data.session) : null;
}

export async function getAccessToken(): Promise<string | undefined> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token;
}

export async function authHeaders(): Promise<Record<string, string>> {
  const token = await getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ─── FLOWS ──────────────────────────────────────────────────

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

export async function signIn(email: string, password: string): Promise<AuthSessionInfo> {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  fail(error);
  if (!data.session) throw new Error("Sign-in did not return a session.");
  return toSessionInfo(data.session);
}

export async function signOut(): Promise<void> {
  // "local" ends this browser's session; the refresh token is revoked server-side.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  fail(error);
}

// Returns true when the account still needs its email confirmed (the usual
// case); false when the project has email confirmation turned off and the
// user is already signed in.
export async function signUp(args: {
  email: string;
  password: string;
  name: string;
  phoneNumber: string;
  role: Exclude<UserRole, "admin">;
}): Promise<{ needsConfirmation: boolean }> {
  const { data, error } = await supabase.auth.signUp({
    email: args.email.trim().toLowerCase(),
    password: args.password,
    options: {
      // `role` here is only a request: the sign-up trigger copies it into
      // app_metadata if, and only if, it is tenant/manager/landlord.
      data: { name: args.name, phone_number: args.phoneNumber, role: args.role },
    },
  });
  fail(error);
  return { needsConfirmation: !data.session };
}

export async function confirmSignUp(email: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: code.trim(),
    type: "email",
  });
  fail(error);
}

export async function resendSignUpCode(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({
    type: "signup",
    email: email.trim().toLowerCase(),
  });
  fail(error);
}

// Sends a 6-digit recovery code (the "Reset password" email template must
// include {{ .Token }} — see SUPABASE_SETUP.md).
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase());
  fail(error);
}

// Verifying the recovery code signs the user in; the password is then updated
// on that session, and the session is ended so the user signs in again with
// the new password (the sign-in page shows a "password reset" screen and
// would otherwise be redirected away by the auth provider).
export async function confirmPasswordReset(args: {
  email: string;
  code: string;
  newPassword: string;
}): Promise<void> {
  const { error: otpError } = await supabase.auth.verifyOtp({
    email: args.email.trim().toLowerCase(),
    token: args.code.trim(),
    type: "recovery",
  });
  fail(otpError);
  const { error } = await supabase.auth.updateUser({ password: args.newPassword });
  // End the recovery session whether or not the update worked.
  await supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  fail(error);
}

// ─── REACT ──────────────────────────────────────────────────

export type AuthStatus = "configuring" | "authenticated" | "unauthenticated";

export function useAuthStatus(): AuthStatus {
  const [status, setStatus] = useState<AuthStatus>("configuring");
  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setStatus(data.session ? "authenticated" : "unauthenticated");
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setStatus(session ? "authenticated" : "unauthenticated");
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return status;
}
