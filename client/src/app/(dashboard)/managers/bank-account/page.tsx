"use client";

import Header from "@/components/Header";
import {
  useGetAuthUserQuery,
  useGetBanksQuery,
  useGetMyPayoutAccountQuery,
  useResolveAccountQuery,
  useSavePayoutAccountMutation,
} from "@/state/api";
import { CheckCircle, Building2, Loader2, AlertCircle, UserCheck } from "lucide-react";
import { useState, useEffect, useMemo } from "react";

const BankAccountPage = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const userRole = authUser?.userRole?.toLowerCase();
  const userType = userRole === "landlord" ? "landlord" : "manager";

  const { data: banks, isLoading: banksLoading } = useGetBanksQuery();
  const { data: existingAccount, isLoading: accountLoading } =
    useGetMyPayoutAccountQuery({ userType });
  const [saveAccount] = useSavePayoutAccountMutation();

  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankSearch, setBankSearch] = useState("");
  const [showBankDropdown, setShowBankDropdown] = useState(false);

  // Auto-resolve: only query when we have both bankCode and 10-digit account number
  const shouldResolve = bankCode.length > 0 && accountNumber.length === 10;
  const {
    data: resolvedData,
    isFetching: isResolving,
    isError: resolveError,
  } = useResolveAccountQuery(
    { accountNumber, bankCode },
    { skip: !shouldResolve }
  );

  // Auto-fill account name when resolved
  useEffect(() => {
    if (resolvedData?.account_name) {
      setAccountName(resolvedData.account_name);
    }
  }, [resolvedData]);

  // Clear resolved name when bank or account number changes to incomplete
  useEffect(() => {
    if (!shouldResolve) {
      setAccountName("");
    }
  }, [shouldResolve]);

  useEffect(() => {
    if (existingAccount) {
      setBankName(existingAccount.bankName || "");
      setAccountNumber(existingAccount.accountNumber || "");
      setAccountName(existingAccount.accountName || "");
      // Find bank code from existing bank name
      if (banks && existingAccount.bankName) {
        const bank = banks.find((b: any) => b.name === existingAccount.bankName);
        if (bank) {
          setBankCode(bank.code);
          setBankSearch(bank.name);
        }
      }
    }
  }, [existingAccount, banks]);

  const handleBankSelect = (code: string, name: string) => {
    setBankCode(code);
    setBankName(name);
    setBankSearch(name);
    setShowBankDropdown(false);
    setAccountName("");
  };

  const handleAccountNumberChange = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 10);
    setAccountNumber(digits);
    if (digits.length < 10) {
      setAccountName("");
    }
  };

  const filteredBanks = useMemo(() => {
    if (!banks) return [];
    if (!bankSearch.trim()) return banks;
    const q = bankSearch.toLowerCase();
    return banks.filter((b: any) => b.name.toLowerCase().includes(q));
  }, [banks, bankSearch]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountName) return;
    await saveAccount({
      userType,
      bankName,
      accountNumber,
      accountName,
      bankCode,
    });
  };

  if (accountLoading || banksLoading) {
    return (
      <div className="p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-48 bg-muted rounded" />
          <div className="h-40 bg-muted rounded-xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-2xl">
      <Header
        title="Bank Account"
        subTitle="Set up your payout bank account"
      />

      {existingAccount?.isVerified && (
        <div className="mt-4 flex items-center gap-2 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg">
          <CheckCircle className="h-4 w-4 text-green-600" />
          <span className="text-sm text-green-700 dark:text-green-400">
            Your bank account is verified and ready for payouts.
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-5">
        {/* Bank — searchable dropdown */}
        <div className="relative">
          <label className="text-sm font-medium text-foreground">Bank</label>
          <input
            type="text"
            value={bankSearch}
            onChange={(e) => {
              setBankSearch(e.target.value);
              setShowBankDropdown(true);
              if (!e.target.value) {
                setBankCode("");
                setBankName("");
              }
            }}
            onFocus={() => setShowBankDropdown(true)}
            placeholder="Search for your bank..."
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            required
            autoComplete="off"
          />
          {showBankDropdown && filteredBanks.length > 0 && (
            <div className="absolute z-50 mt-1 w-full max-h-48 overflow-y-auto rounded-lg border border-border bg-background shadow-lg">
              {filteredBanks.map((bank: any) => (
                <button
                  type="button"
                  key={bank.id}
                  onClick={() => handleBankSelect(bank.code, bank.name)}
                  className={`w-full text-left px-3 py-2 text-sm hover:bg-accent transition-colors ${
                    bank.code === bankCode ? "bg-primary-50 dark:bg-primary-950/30 text-primary-700 dark:text-primary-300 font-medium" : "text-foreground"
                  }`}
                >
                  {bank.name}
                </button>
              ))}
            </div>
          )}
          {showBankDropdown && bankSearch && filteredBanks.length === 0 && (
            <div className="absolute z-50 mt-1 w-full rounded-lg border border-border bg-background shadow-lg p-3 text-sm text-muted-foreground">
              No banks found
            </div>
          )}
          {/* Click-away listener */}
          {showBankDropdown && (
            <div className="fixed inset-0 z-40" onClick={() => setShowBankDropdown(false)} />
          )}
        </div>

        {/* Account Number */}
        <div>
          <label className="text-sm font-medium text-foreground">
            Account Number
          </label>
          <input
            type="text"
            inputMode="numeric"
            value={accountNumber}
            onChange={(e) => handleAccountNumberChange(e.target.value)}
            placeholder="10-digit account number"
            maxLength={10}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            required
          />
          {accountNumber.length > 0 && accountNumber.length < 10 && (
            <p className="mt-1 text-xs text-muted-foreground">
              {10 - accountNumber.length} digit{10 - accountNumber.length !== 1 ? "s" : ""} remaining
            </p>
          )}
        </div>

        {/* Account Name — auto-resolved, read-only */}
        <div>
          <label className="text-sm font-medium text-foreground">
            Account Name
          </label>

          {isResolving ? (
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/20 px-3 py-2.5">
              <Loader2 className="h-4 w-4 text-amber-600 animate-spin" />
              <span className="text-sm text-amber-700 dark:text-amber-400">Verifying account...</span>
            </div>
          ) : resolveError && shouldResolve ? (
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/20 px-3 py-2.5">
              <AlertCircle className="h-4 w-4 text-rose-600" />
              <span className="text-sm text-rose-700 dark:text-rose-400">
                Could not verify this account. Please check the number and bank.
              </span>
            </div>
          ) : accountName ? (
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-green-200 dark:border-green-800 bg-green-50/50 dark:bg-green-950/20 px-3 py-2.5">
              <UserCheck className="h-4 w-4 text-green-600" />
              <span className="text-sm font-semibold text-green-700 dark:text-green-400">
                {accountName}
              </span>
            </div>
          ) : (
            <div className="mt-1 rounded-lg border border-input bg-muted/30 px-3 py-2.5">
              <span className="text-sm text-muted-foreground">
                {!bankCode ? "Select a bank first" : accountNumber.length < 10 ? "Enter your 10-digit account number" : "—"}
              </span>
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={!accountName || isResolving}
          className="px-6 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {existingAccount ? "Update Bank Account" : "Save Bank Account"}
        </button>
      </form>

      {existingAccount && (
        <div className="mt-8 p-4 bg-card border border-border rounded-xl">
          <h3 className="font-semibold text-foreground mb-3 flex items-center gap-2">
            <Building2 className="h-4 w-4" />
            Current Account
          </h3>
          <div className="space-y-1 text-sm">
            <p>
              <span className="text-muted-foreground">Bank:</span>{" "}
              {existingAccount.bankName}
            </p>
            <p>
              <span className="text-muted-foreground">Account:</span>{" "}
              {existingAccount.accountNumber}
            </p>
            <p>
              <span className="text-muted-foreground">Name:</span>{" "}
              {existingAccount.accountName}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default BankAccountPage;
