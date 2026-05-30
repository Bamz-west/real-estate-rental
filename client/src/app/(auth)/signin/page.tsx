"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  signIn,
  signOut,
  resetPassword,
  confirmResetPassword,
} from "aws-amplify/auth";
import { Button } from "@/components/ui/button";
import { Eye, EyeOff, Loader2, ArrowLeft, MailCheck } from "lucide-react";

type Step = "signIn" | "forgotRequest" | "forgotConfirm" | "forgotDone";

const PASSWORD_MIN = 8;

export default function SignInPage() {
  const router = useRouter();

  const [step, setStep] = useState<Step>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Forgot-password sub-flow state
  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [deliveryHint, setDeliveryHint] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function safeSignOut() {
    try {
      await signOut();
    } catch {
      // nobody was signed in
    }
  }

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      // Amplify v6 throws if a previous session is still active.
      await safeSignOut();

      const result = await signIn({
        username: email.trim().toLowerCase(),
        password,
      });

      if (!result.isSignedIn && result.nextStep?.signInStep !== "DONE") {
        const stepName = result.nextStep?.signInStep;
        setError(
          `Additional verification is required (${stepName}). Please contact support.`
        );
        await safeSignOut();
        return;
      }

      // authProvider listens to Hub events and will redirect to "/" once the
      // user state propagates. Push as a fallback in case we're still here.
      router.replace("/");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Sign-in failed";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const output = await resetPassword({
        username: resetEmail.trim().toLowerCase(),
      });
      const dest = output.nextStep?.codeDeliveryDetails?.destination;
      setDeliveryHint(dest || null);
      setStep("forgotConfirm");
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Could not send reset code. Please try again.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < PASSWORD_MIN) {
      setError(`Password must be at least ${PASSWORD_MIN} characters.`);
      return;
    }
    setSubmitting(true);
    try {
      await confirmResetPassword({
        username: resetEmail.trim().toLowerCase(),
        confirmationCode: resetCode.trim(),
        newPassword,
      });
      setStep("forgotDone");
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Could not reset password. Check the code and try again.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const goToSignIn = () => {
    setError(null);
    setResetEmail("");
    setResetCode("");
    setNewPassword("");
    setDeliveryHint(null);
    setStep("signIn");
  };

  // -- Render branches --

  if (step === "forgotRequest") {
    return (
      <ForgotRequest
        email={resetEmail}
        setEmail={setResetEmail}
        onSubmit={handleResetRequest}
        onBack={goToSignIn}
        submitting={submitting}
        error={error}
      />
    );
  }

  if (step === "forgotConfirm") {
    return (
      <ForgotConfirm
        email={resetEmail}
        deliveryHint={deliveryHint}
        code={resetCode}
        setCode={setResetCode}
        newPassword={newPassword}
        setNewPassword={setNewPassword}
        showNewPassword={showNewPassword}
        setShowNewPassword={setShowNewPassword}
        onSubmit={handleResetConfirm}
        onBack={goToSignIn}
        submitting={submitting}
        error={error}
      />
    );
  }

  if (step === "forgotDone") {
    return <ForgotDone onContinue={goToSignIn} />;
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Welcome back
        </h1>
        <p className="text-sm text-muted-foreground">
          Sign in to your Havyn account to continue.
        </p>
      </header>

      <form onSubmit={handleSignIn} className="space-y-4">
        <Field
          label="Email"
          htmlFor="signin-email"
        >
          <input
            id="signin-email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
        </Field>

        <Field
          label="Password"
          htmlFor="signin-password"
          rightSlot={
            <button
              type="button"
              onClick={() => setStep("forgotRequest")}
              className="text-xs font-medium text-primary hover:underline focus:outline-none focus:underline"
            >
              Forgot password?
            </button>
          }
        >
          <PasswordInput
            id="signin-password"
            value={password}
            onChange={setPassword}
            visible={showPassword}
            onToggleVisible={() => setShowPassword((v) => !v)}
            autoComplete="current-password"
            placeholder="Enter your password"
          />
        </Field>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        <Button
          type="submit"
          disabled={submitting || !email || !password}
          className="w-full h-11 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90"
        >
          {submitting ? (
            <span className="flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Signing in…
            </span>
          ) : (
            "Sign in"
          )}
        </Button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        Don&apos;t have an account?{" "}
        <Link
          href="/signup"
          className="text-primary font-medium hover:underline"
        >
          Sign up
        </Link>
      </p>
    </div>
  );
}

// ---------- sub-views ----------

function ForgotRequest(props: {
  email: string;
  setEmail: (v: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onBack: () => void;
  submitting: boolean;
  error: string | null;
}) {
  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Reset your password
        </h1>
        <p className="text-sm text-muted-foreground">
          Enter the email address associated with your account. We&apos;ll send
          you a code to reset your password.
        </p>
      </header>

      <form onSubmit={props.onSubmit} className="space-y-4">
        <Field label="Email" htmlFor="reset-email">
          <input
            id="reset-email"
            type="email"
            autoComplete="username"
            required
            value={props.email}
            onChange={(e) => props.setEmail(e.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
        </Field>

        {props.error && <ErrorMessage>{props.error}</ErrorMessage>}

        <Button
          type="submit"
          disabled={props.submitting || !props.email}
          className="w-full h-11 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90"
        >
          {props.submitting ? (
            <span className="flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Sending code…
            </span>
          ) : (
            "Send reset code"
          )}
        </Button>

        <BackLink onClick={props.onBack}>Back to sign in</BackLink>
      </form>
    </div>
  );
}

function ForgotConfirm(props: {
  email: string;
  deliveryHint: string | null;
  code: string;
  setCode: (v: string) => void;
  newPassword: string;
  setNewPassword: (v: string) => void;
  showNewPassword: boolean;
  setShowNewPassword: (fn: (v: boolean) => boolean) => void;
  onSubmit: (e: React.FormEvent) => void;
  onBack: () => void;
  submitting: boolean;
  error: string | null;
}) {
  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Enter your reset code
        </h1>
        <p className="text-sm text-muted-foreground">
          We sent a code to{" "}
          <span className="font-medium text-foreground">
            {props.deliveryHint || props.email}
          </span>
          . Enter it below along with a new password.
        </p>
      </header>

      <form onSubmit={props.onSubmit} className="space-y-4">
        <Field label="Verification code" htmlFor="reset-code">
          <input
            id="reset-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={props.code}
            onChange={(e) => props.setCode(e.target.value)}
            placeholder="123456"
            className={`${inputClass} tracking-widest`}
          />
        </Field>

        <Field label="New password" htmlFor="reset-new-password">
          <PasswordInput
            id="reset-new-password"
            value={props.newPassword}
            onChange={props.setNewPassword}
            visible={props.showNewPassword}
            onToggleVisible={() => props.setShowNewPassword((v) => !v)}
            autoComplete="new-password"
            placeholder={`At least ${PASSWORD_MIN} characters`}
            minLength={PASSWORD_MIN}
          />
        </Field>

        {props.error && <ErrorMessage>{props.error}</ErrorMessage>}

        <Button
          type="submit"
          disabled={
            props.submitting ||
            !props.code ||
            props.newPassword.length < PASSWORD_MIN
          }
          className="w-full h-11 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90"
        >
          {props.submitting ? (
            <span className="flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Updating password…
            </span>
          ) : (
            "Reset password"
          )}
        </Button>

        <BackLink onClick={props.onBack}>Back to sign in</BackLink>
      </form>
    </div>
  );
}

function ForgotDone({ onContinue }: { onContinue: () => void }) {
  return (
    <div className="space-y-6 text-center">
      <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
        <MailCheck className="w-6 h-6 text-primary" />
      </div>
      <header className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Password updated
        </h1>
        <p className="text-sm text-muted-foreground">
          Your password has been reset. Sign in with your new password to
          continue.
        </p>
      </header>
      <Button
        type="button"
        onClick={onContinue}
        className="w-full h-11 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90"
      >
        Back to sign in
      </Button>
    </div>
  );
}

// ---------- shared primitives ----------

const inputClass =
  "w-full h-11 px-3.5 text-sm rounded-lg border border-input bg-background text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-ring focus:ring-2 focus:ring-ring/20 transition-colors";

function Field({
  label,
  htmlFor,
  rightSlot,
  children,
}: {
  label: string;
  htmlFor: string;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label
          htmlFor={htmlFor}
          className="text-sm font-medium text-foreground"
        >
          {label}
        </label>
        {rightSlot}
      </div>
      {children}
    </div>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  visible,
  onToggleVisible,
  autoComplete,
  placeholder,
  minLength,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  visible: boolean;
  onToggleVisible: () => void;
  autoComplete: string;
  placeholder?: string;
  minLength?: number;
}) {
  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? "text" : "password"}
        autoComplete={autoComplete}
        required
        minLength={minLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`${inputClass} pr-11`}
      />
      <button
        type="button"
        onClick={onToggleVisible}
        tabIndex={-1}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 flex items-center justify-center w-11 text-muted-foreground hover:text-foreground transition-colors focus:outline-none"
      >
        {visible ? (
          <EyeOff className="w-4 h-4" />
        ) : (
          <Eye className="w-4 h-4" />
        )}
      </button>
    </div>
  );
}

function ErrorMessage({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-sm text-rose-600">
      {children}
    </div>
  );
}

function BackLink({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
    >
      <ArrowLeft className="w-4 h-4" />
      {children}
    </button>
  );
}
