"use client";

import { useEffect, useState } from "react";
import posthog from "posthog-js";
import Link from "next/link";
import { Button } from "@/components/ui/button";

// ─── COOKIE / ANALYTICS CONSENT (NDPR / GDPR) ────────────────
// Non-essential tracking (PostHog) is opt-out by default. This banner records
// the user's choice and toggles PostHog capturing accordingly. The choice is
// persisted so the banner only shows once until the user clears it.

const CONSENT_KEY = "havyn_cookie_consent"; // "accepted" | "rejected"

function applyConsent(choice: "accepted" | "rejected") {
  try {
    if (choice === "accepted") posthog.opt_in_capturing();
    else posthog.opt_out_capturing();
  } catch {
    // PostHog not initialised (no key) — nothing to toggle.
  }
}

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const stored =
      typeof window !== "undefined" ? localStorage.getItem(CONSENT_KEY) : null;
    if (stored === "accepted" || stored === "rejected") {
      // Re-assert the prior choice on every load so analytics state matches.
      applyConsent(stored);
      return;
    }
    setVisible(true);
  }, []);

  const choose = (choice: "accepted" | "rejected") => {
    localStorage.setItem(CONSENT_KEY, choice);
    applyConsent(choice);
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Cookie consent"
      className="fixed inset-x-0 bottom-0 z-[100] p-4"
    >
      <div className="mx-auto max-w-3xl rounded-xl border bg-background/95 p-4 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:flex sm:items-center sm:gap-4">
        <p className="text-sm text-muted-foreground">
          We use essential cookies to run Havyn and, with your consent, analytics
          cookies to improve the product. Read our{" "}
          <Link href="/cookies" className="underline underline-offset-2">
            Cookie Policy
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="underline underline-offset-2">
            Privacy Policy
          </Link>
          .
        </p>
        <div className="mt-3 flex shrink-0 gap-2 sm:mt-0">
          <Button variant="outline" size="sm" onClick={() => choose("rejected")}>
            Reject non-essential
          </Button>
          <Button size="sm" onClick={() => choose("accepted")}>
            Accept all
          </Button>
        </div>
      </div>
    </div>
  );
}
