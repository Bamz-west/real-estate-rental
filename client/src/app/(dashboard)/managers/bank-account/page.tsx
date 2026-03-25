"use client";

import Header from "@/components/Header";
import {
  useGetAuthUserQuery,
  useGetBanksQuery,
  useGetMyPayoutAccountQuery,
  useSavePayoutAccountMutation,
} from "@/state/api";
import { CheckCircle, Building2 } from "lucide-react";
import { useState, useEffect } from "react";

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

  useEffect(() => {
    if (existingAccount) {
      setBankName(existingAccount.bankName || "");
      setAccountNumber(existingAccount.accountNumber || "");
      setAccountName(existingAccount.accountName || "");
    }
  }, [existingAccount]);

  const handleBankChange = (code: string) => {
    setBankCode(code);
    const bank = banks?.find((b: any) => b.code === code);
    setBankName(bank?.name || "");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
        <div>
          <label className="text-sm font-medium text-foreground">Bank</label>
          <select
            value={bankCode}
            onChange={(e) => handleBankChange(e.target.value)}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            required
          >
            <option value="">Select bank...</option>
            {banks?.map((bank: any) => (
              <option key={bank.id} value={bank.code}>
                {bank.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-sm font-medium text-foreground">
            Account Number
          </label>
          <input
            type="text"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder="10-digit account number"
            maxLength={10}
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            required
          />
        </div>

        <div>
          <label className="text-sm font-medium text-foreground">
            Account Name
          </label>
          <input
            type="text"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            placeholder="Name on the account"
            className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            required
          />
        </div>

        <button
          type="submit"
          className="px-6 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium hover:bg-primary/90 transition-colors"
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
