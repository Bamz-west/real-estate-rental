"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn, signOut, fetchAuthSession } from "aws-amplify/auth";
import { Button } from "@/components/ui/button";
import { ShieldCheck, Loader2, ArrowLeft } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "";

type Step = "creds" | "totp";

const AdminLoginPage = () => {
  const router = useRouter();
  const [step, setStep] = useState<Step>("creds");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apiBase = API_URL.replace(/\/$/, "");

  async function getIdToken(): Promise<string> {
    const session = await fetchAuthSession();
    const t = session.tokens?.idToken?.toString();
    if (!t) throw new Error("Session expired. Sign in again.");
    return t;
  }

  async function safeSignOut() {
    try {
      await signOut();
    } catch {
      // ignore — nobody was signed in
    }
  }

  const handleCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      // signIn refuses if a previous session is still active. Clear first.
      await safeSignOut();

      const result = await signIn({
        username: email.trim().toLowerCase(),
        password,
      });

      const stepName = result.nextStep?.signInStep;
      if (!result.isSignedIn && stepName !== "DONE") {
        setError(
          `This account requires an additional Cognito challenge (${stepName}) that the admin portal does not yet handle. Contact a SuperAdmin.`
        );
        await safeSignOut();
        return;
      }

      // Confirm the caller is an active admin tier before exposing the TOTP step.
      const session = await fetchAuthSession();
      const sub = session.tokens?.idToken?.payload?.sub as string | undefined;
      const idToken = session.tokens?.idToken?.toString();
      if (!sub || !idToken) {
        await safeSignOut();
        setError("Authentication succeeded but no token was returned.");
        return;
      }

      const meRes = await fetch(`${apiBase}/admin/me/${sub}`, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!meRes.ok) {
        await safeSignOut();
        if (meRes.status === 403 || meRes.status === 404) {
          setError("This account is not authorized for the admin portal.");
        } else {
          setError(`Could not load admin profile (${meRes.status}).`);
        }
        return;
      }
      const me = await meRes.json();
      if (!me?.isActive) {
        await safeSignOut();
        setError("This admin account is not active. Contact a SuperAdmin.");
        return;
      }

      setStep("totp");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Sign-in failed";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const idToken = await getIdToken();
      const verifyRes = await fetch(`${apiBase}/mfa/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ code: code.trim(), for: "admin_login" }),
      });
      if (!verifyRes.ok) {
        const data = await verifyRes.json().catch(() => ({}));
        setError(data?.message || `Verification failed (${verifyRes.status})`);
        return;
      }

      // Start the hardened admin session (15-min idle / 8h absolute /
      // 1-concurrent). Supersedes any prior Active session for this admin.
      const startRes = await fetch(`${apiBase}/admin/session/start`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
      });
      if (!startRes.ok) {
        const data = await startRes.json().catch(() => ({}));
        setError(data?.message || `Could not start admin session (${startRes.status}).`);
        return;
      }

      router.replace("/admin/dashboard");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Verification failed";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleBack = async () => {
    setError(null);
    setCode("");
    await safeSignOut();
    setStep("creds");
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-5 h-5 text-primary-700" />
        <h1 className="text-xl font-semibold text-foreground">
          Admin sign-in
        </h1>
      </div>

      {step === "creds" ? (
        <form onSubmit={handleCreds} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Restricted access. All actions are logged. Use the credentials issued by a SuperAdmin.
          </p>

          <div>
            <label className="text-sm font-medium text-foreground">Email</label>
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
            />
          </div>

          <div>
            <label className="text-sm font-medium text-foreground">Password</label>
            <input
              type="password"
              autoComplete="current-password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
            />
          </div>

          {error && <p className="text-sm text-rose-600">{error}</p>}

          <Button
            type="submit"
            disabled={submitting || !email || !password}
            className="w-full bg-primary-700 text-white rounded-xl"
          >
            {submitting ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Signing in…
              </span>
            ) : (
              "Continue"
            )}
          </Button>
        </form>
      ) : (
        <form onSubmit={handleTotp} className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Enter the 6-digit code from your authenticator app, or one of your single-use backup codes.
          </p>

          <div>
            <label className="text-sm font-medium text-foreground">Authentication code</label>
            <input
              type="text"
              inputMode="text"
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoFocus
              className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-border/50 bg-background tracking-widest"
            />
          </div>

          {error && <p className="text-sm text-rose-600">{error}</p>}

          <Button
            type="submit"
            disabled={submitting || code.trim().length < 6}
            className="w-full bg-primary-700 text-white rounded-xl"
          >
            {submitting ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Verifying…
              </span>
            ) : (
              "Verify and continue"
            )}
          </Button>

          <button
            type="button"
            onClick={handleBack}
            className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="w-4 h-4" />
            Use a different account
          </button>
        </form>
      )}
    </div>
  );
};

export default AdminLoginPage;
