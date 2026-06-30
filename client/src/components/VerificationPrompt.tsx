"use client";

import Link from "next/link";
import { useGetAuthUserQuery } from "@/state/api";
import { ShieldCheck, ShieldAlert, Clock, ArrowRight } from "lucide-react";

/**
 * Surfaces a prompt for users who haven't completed identity verification.
 * The actual verification widget lives on the Settings page (SettingsForm) —
 * this banner just makes it discoverable from a user's landing page instead of
 * being buried in Settings. Pass the role-appropriate settings href.
 */
const VerificationPrompt = ({ settingsHref = "/tenants/settings" }: { settingsHref?: string }) => {
  const { data: authUser } = useGetAuthUserQuery();
  const info = authUser?.userInfo as any;

  if (!info) return null;

  const status: string | null = info.verificationStatus ?? null;
  const alreadyVerified =
    info.isVerified || info.ninVerified || info.verificationTier === "id_verified" || info.verificationTier === "verified_agent";

  // Fully verified — nothing to prompt.
  if (alreadyVerified && status !== "expired") return null;

  // Verification submitted and awaiting result — show a calm "in progress" note.
  if (status === "pending" || status === "appeal_pending") {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/30 px-4 py-3">
        <Clock className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-blue-700 dark:text-blue-400">Verification in progress</p>
          <p className="text-xs text-blue-600/80 dark:text-blue-400/80">
            We&apos;re reviewing your identity. This usually completes within a few minutes.
          </p>
        </div>
      </div>
    );
  }

  const expired = status === "expired" || info.verificationTier === "expired";
  const Icon = expired ? ShieldAlert : ShieldCheck;

  return (
    <Link
      href={settingsHref}
      className={`group flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
        expired
          ? "border-orange-200 dark:border-orange-900 bg-orange-50 dark:bg-orange-950/30 hover:bg-orange-100/70 dark:hover:bg-orange-950/50"
          : "border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100/70 dark:hover:bg-amber-950/50"
      }`}
    >
      <Icon
        className={`w-5 h-5 flex-shrink-0 ${
          expired ? "text-orange-600 dark:text-orange-400" : "text-amber-600 dark:text-amber-400"
        }`}
      />
      <div className="min-w-0 flex-1">
        <p
          className={`text-sm font-medium ${
            expired ? "text-orange-700 dark:text-orange-400" : "text-amber-700 dark:text-amber-400"
          }`}
        >
          {expired ? "Re-verify your identity" : "Verify your identity"}
        </p>
        <p
          className={`text-xs ${
            expired ? "text-orange-600/80 dark:text-orange-400/80" : "text-amber-600/80 dark:text-amber-400/80"
          }`}
        >
          {expired
            ? "Your verification has expired. Re-verify to keep full access."
            : "Verify with your NIN or BVN and a quick selfie to unlock trusted status and priority access."}
        </p>
      </div>
      <ArrowRight
        className={`w-4 h-4 flex-shrink-0 transition-transform group-hover:translate-x-0.5 ${
          expired ? "text-orange-600 dark:text-orange-400" : "text-amber-600 dark:text-amber-400"
        }`}
      />
    </Link>
  );
};

export default VerificationPrompt;
