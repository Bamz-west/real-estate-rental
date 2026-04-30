"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { CheckCircle2, ShieldCheck } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "";

const AdminInviteAcceptForm = () => {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const valid = name.trim() && password.length >= 12 && password === confirm && token;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL.replace(/\/$/, "")}/admin-invite/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, name: name.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.message || `Request failed (${res.status})`);
        return;
      }
      setDone(true);
    } catch (err: any) {
      setError(err?.message || "Network error");
    } finally {
      setSubmitting(false);
    }
  };

  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-md text-center bg-card border border-border/50 rounded-xl p-8 shadow-sm">
          <h2 className="text-lg font-semibold text-foreground mb-2">Invalid invitation link</h2>
          <p className="text-sm text-muted-foreground">
            This page expects a token query parameter. Please use the link from your invitation email.
          </p>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-md text-center bg-card border border-border/50 rounded-xl p-8 shadow-sm">
          <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-emerald-100 flex items-center justify-center">
            <CheckCircle2 className="w-6 h-6 text-emerald-600" />
          </div>
          <h2 className="text-lg font-semibold text-foreground mb-2">Account created</h2>
          <p className="text-sm text-muted-foreground">
            Your account has been created and is awaiting activation by a second SuperAdmin. You&apos;ll be able to
            sign in once they approve.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <form onSubmit={onSubmit} className="w-full max-w-md bg-card border border-border/50 rounded-xl p-8 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-primary-700" />
          <h1 className="text-xl font-semibold text-foreground">Accept admin invitation</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Set your name and a password to claim the invitation. After submitting, a second SuperAdmin must approve
          your account before you can sign in.
        </p>

        <div>
          <label className="text-sm font-medium text-foreground">Full name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
          />
        </div>

        <div>
          <label className="text-sm font-medium text-foreground">Password (min. 12 chars)</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={12}
            required
            className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
          />
        </div>

        <div>
          <label className="text-sm font-medium text-foreground">Confirm password</label>
          <input
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            minLength={12}
            required
            className="mt-1 w-full px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
          />
          {confirm && password !== confirm && (
            <p className="text-xs text-rose-600 mt-1">Passwords do not match.</p>
          )}
        </div>

        {error && <p className="text-sm text-rose-600">{error}</p>}

        <Button type="submit" disabled={!valid || submitting} className="w-full bg-primary-700 text-white rounded-xl">
          {submitting ? "Creating account..." : "Accept invitation"}
        </Button>
      </form>
    </div>
  );
};

const AdminInviteAcceptPage = () => (
  <Suspense
    fallback={
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-md text-center bg-card border border-border/50 rounded-xl p-8 shadow-sm">
          <p className="text-sm text-muted-foreground">Loading invitation...</p>
        </div>
      </div>
    }
  >
    <AdminInviteAcceptForm />
  </Suspense>
);

export default AdminInviteAcceptPage;
