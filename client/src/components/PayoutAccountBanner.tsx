"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { useGetAuthUserQuery, useGetMyPayoutAccountQuery } from "@/state/api";

// Settlement gap guard: payouts are created automatically but only disburse to a
// saved bank account. Until the recipient adds one, their payouts park as
// BlockedNoAccount (a cron auto-unblocks once a bank exists). This banner makes
// that requirement visible so earnings don't silently stall. Renders nothing
// once a usable payout account (with a Paystack recipient code) is on file.
const PayoutAccountBanner = ({ href }: { href: string }) => {
  const { data: authUser } = useGetAuthUserQuery();
  const userRole = authUser?.userRole?.toLowerCase();
  const userType = userRole === "landlord" ? "landlord" : "manager";

  const { data: account, isLoading } = useGetMyPayoutAccountQuery(
    { userType },
    { skip: !authUser }
  );

  // Don't flash the banner before we know, and hide it once a usable account
  // exists. A row without a recipient code can't receive transfers yet, so we
  // still prompt in that case.
  if (isLoading || !authUser) return null;
  if (account && account.paystackRecipientCode) return null;

  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 px-4 py-3 hover:bg-amber-100/70 dark:hover:bg-amber-950/50 transition-colors"
    >
      <span className="shrink-0 w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center">
        <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
          {account ? "Finish setting up your payout account" : "Add a bank account to receive payouts"}
        </p>
        <p className="text-xs text-amber-700 dark:text-amber-300/80">
          Your earnings are calculated automatically, but they can only be paid out once a verified bank account is on file. Until then, payouts are held.
        </p>
      </div>
      <ArrowRight className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
    </Link>
  );
};

export default PayoutAccountBanner;
