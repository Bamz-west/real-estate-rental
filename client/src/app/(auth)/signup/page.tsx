"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  signUp,
  confirmSignUp,
  resendSignUpCode,
  signIn,
  signOut,
} from "aws-amplify/auth";
import { Button } from "@/components/ui/button";
import {
  Eye,
  EyeOff,
  Loader2,
  ArrowLeft,
  CheckCircle2,
} from "lucide-react";

type Step = "form" | "confirm";

type Role = "tenant" | "manager" | "landlord";

const PASSWORD_MIN = 8;

// Accepts MTN/Glo/Airtel/9mobile mobile prefixes in local (0xx) or E.164 (+234)
// form. Same pattern used by lib/schemas.ts so applications/settings/signup all
// agree on what a valid Nigerian number looks like.
const NIGERIAN_PHONE_REGEX = /^(\+234|0)[789]\d{9}$/;

function stripPhoneFormatting(input: string): string {
  return input.replace(/[\s-]/g, "");
}

// Cognito's phone_number attribute requires E.164 — convert 080... → +23480...
function toE164Nigeria(input: string): string {
  const cleaned = stripPhoneFormatting(input);
  if (cleaned.startsWith("+234")) return cleaned;
  if (cleaned.startsWith("0")) return "+234" + cleaned.slice(1);
  return cleaned;
}

const ROLES: { value: Role; label: string; description: string }[] = [
  {
    value: "tenant",
    label: "Tenant",
    description: "I'm looking for a place to rent.",
  },
  {
    value: "manager",
    label: "Agent / Manager",
    description: "I list and manage properties for others.",
  },
  {
    value: "landlord",
    label: "Landlord",
    description: "I own properties I want to rent out.",
  },
];

export default function SignUpPage() {
  const router = useRouter();

  const [step, setStep] = useState<Step>("form");

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<Role>("tenant");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Our Cognito pool is configured with email as an *alias*, not as the
  // username itself. That means the username cannot be an email-format string
  // ("Username cannot be of email format, since user pool is configured for
  // email alias"). We generate an opaque username instead and set the email as
  // an attribute — the email alias still lets the user sign in by email later.
  // Keep it stable across the confirm/resend steps (those address the user by
  // the actual username, since the email alias isn't active until verified).
  const usernameRef = useRef<string>(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `u-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const [code, setCode] = useState("");
  const [deliveryHint, setDeliveryHint] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resentNotice, setResentNotice] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function safeSignOut() {
    try {
      await signOut();
    } catch {
      // nobody was signed in
    }
  }

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = fullName.trim().replace(/\s+/g, " ");
    if (trimmedName.length < 2) {
      setError("Please enter your full name.");
      return;
    }
    const cleanedPhone = stripPhoneFormatting(phoneNumber);
    if (!NIGERIAN_PHONE_REGEX.test(cleanedPhone)) {
      setError(
        "Enter a valid Nigerian phone number (e.g. 08012345678 or +2348012345678)."
      );
      return;
    }
    if (password.length < PASSWORD_MIN) {
      setError(`Password must be at least ${PASSWORD_MIN} characters.`);
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      const e164Phone = toE164Nigeria(cleanedPhone);
      const result = await signUp({
        username: usernameRef.current,
        password,
        options: {
          userAttributes: {
            email: normalizedEmail,
            name: trimmedName,
            phone_number: e164Phone,
            "custom:role": role,
          },
        },
      });

      if (result.isSignUpComplete) {
        // No verification step required — sign in directly.
        await safeSignOut();
        await signIn({ username: usernameRef.current, password });
        router.replace("/");
        return;
      }

      const nextStep = result.nextStep;
      const dest =
        nextStep && nextStep.signUpStep === "CONFIRM_SIGN_UP"
          ? nextStep.codeDeliveryDetails?.destination
          : null;
      setDeliveryHint(dest || null);
      setStep("confirm");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not create account.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await confirmSignUp({
        username: usernameRef.current,
        confirmationCode: code.trim(),
      });
      // Auto sign-in so the user doesn't have to re-enter credentials.
      await safeSignOut();
      await signIn({ username: usernameRef.current, password });
      router.replace("/");
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Could not verify the code. Try again.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setResentNotice(null);
    setError(null);
    setResending(true);
    try {
      const out = await resendSignUpCode({
        username: usernameRef.current,
      });
      const dest = out.destination;
      setResentNotice(
        dest ? `A new code was sent to ${dest}.` : "A new code was sent."
      );
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Could not resend code.";
      setError(message);
    } finally {
      setResending(false);
    }
  };

  if (step === "confirm") {
    return (
      <div className="space-y-6">
        <header className="space-y-1.5">
          <div className="mx-auto w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-2">
            <CheckCircle2 className="w-6 h-6 text-primary" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-center">
            Check your email
          </h1>
          <p className="text-sm text-muted-foreground text-center">
            We sent a verification code to{" "}
            <span className="font-medium text-foreground">
              {deliveryHint || email}
            </span>
            . Enter it below to finish creating your account.
          </p>
        </header>

        <form onSubmit={handleConfirm} className="space-y-4">
          <Field label="Verification code" htmlFor="confirm-code">
            <input
              id="confirm-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className={`${inputClass} tracking-widest`}
              autoFocus
            />
          </Field>

          {error && <ErrorMessage>{error}</ErrorMessage>}
          {resentNotice && (
            <p className="text-sm text-emerald-600">{resentNotice}</p>
          )}

          <Button
            type="submit"
            disabled={submitting || code.trim().length < 6}
            className="w-full h-11 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90"
          >
            {submitting ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" /> Verifying…
              </span>
            ) : (
              "Verify and continue"
            )}
          </Button>

          <div className="flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => {
                setStep("form");
                setError(null);
                setCode("");
                setResentNotice(null);
              }}
              className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Use a different email
            </button>
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="font-medium text-primary hover:underline disabled:opacity-60 disabled:no-underline"
            >
              {resending ? "Sending…" : "Resend code"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Create your account
        </h1>
        <p className="text-sm text-muted-foreground">
          Join Havyn to find, list, or manage rental properties in Nigeria.
        </p>
      </header>

      <form onSubmit={handleSignUp} className="space-y-4">
        <Field label="Full name" htmlFor="signup-name">
          <input
            id="signup-name"
            type="text"
            autoComplete="name"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="e.g. John Wayne"
            className={inputClass}
          />
        </Field>

        <Field label="Email" htmlFor="signup-email">
          <input
            id="signup-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={inputClass}
          />
        </Field>

        <Field label="Phone number" htmlFor="signup-phone">
          <input
            id="signup-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            placeholder="08012345678"
            className={inputClass}
          />
        </Field>

        <Field label="Password" htmlFor="signup-password">
          <PasswordInput
            id="signup-password"
            value={password}
            onChange={setPassword}
            visible={showPassword}
            onToggleVisible={() => setShowPassword((v) => !v)}
            autoComplete="new-password"
            placeholder={`At least ${PASSWORD_MIN} characters`}
            minLength={PASSWORD_MIN}
          />
        </Field>

        <Field label="Confirm password" htmlFor="signup-confirm-password">
          <PasswordInput
            id="signup-confirm-password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            visible={showConfirmPassword}
            onToggleVisible={() => setShowConfirmPassword((v) => !v)}
            autoComplete="new-password"
            placeholder="Re-enter your password"
            minLength={PASSWORD_MIN}
          />
        </Field>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">
            I am a…
          </legend>
          <div className="grid grid-cols-1 gap-2">
            {ROLES.map((r) => {
              const selected = role === r.value;
              return (
                <label
                  key={r.value}
                  className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${selected
                      ? "border-primary bg-primary/5"
                      : "border-input bg-background hover:bg-muted/30"
                    }`}
                >
                  <input
                    type="radio"
                    name="role"
                    value={r.value}
                    checked={selected}
                    onChange={() => setRole(r.value)}
                    className="mt-0.5 accent-primary"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {r.label}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {r.description}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        </fieldset>

        {error && <ErrorMessage>{error}</ErrorMessage>}

        <Button
          type="submit"
          disabled={
            submitting ||
            fullName.trim().length < 2 ||
            !email ||
            !NIGERIAN_PHONE_REGEX.test(stripPhoneFormatting(phoneNumber)) ||
            password.length < PASSWORD_MIN ||
            confirmPassword.length < PASSWORD_MIN
          }
          className="w-full h-11 bg-primary text-primary-foreground rounded-lg font-medium hover:bg-primary/90"
        >
          {submitting ? (
            <span className="flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Creating account…
            </span>
          ) : (
            "Create account"
          )}
        </Button>

        <p className="text-xs text-muted-foreground text-center">
          By creating an account, you agree to Havyn&apos;s Terms of Service and
          Privacy Policy.
        </p>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href="/signin"
          className="text-primary font-medium hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

// ---------- shared primitives (kept local to signup; signin has its own) ----------

const inputClass =
  "w-full h-11 px-3.5 text-sm rounded-lg border border-input bg-background text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-ring focus:ring-2 focus:ring-ring/20 transition-colors";

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
        {label}
      </label>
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
