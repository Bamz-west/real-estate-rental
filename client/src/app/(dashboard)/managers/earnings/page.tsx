"use client";

import { useState } from "react";
import Header from "@/components/Header";
import {
  useGetEarningsSummaryQuery,
  useGetMyPayoutsQuery,
  useGetManagedPropertyPaymentsQuery,
} from "@/state/api";
import {
  DollarSign,
  TrendingUp,
  Clock,
  CheckCircle,
  Building2,
  Users,
  Receipt,
  ArrowDownUp,
} from "lucide-react";

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
  }).format(amount);

type Tab = "payments" | "payouts";
type PaymentFilter = "" | "Paid" | "Pending" | "Overdue" | "PartiallyPaid";
type PayoutFilter = "" | "Pending" | "Sent" | "Completed" | "Failed";

const EarningsPage = () => {
  const [activeTab, setActiveTab] = useState<Tab>("payments");
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>("");
  const [payoutFilter, setPayoutFilter] = useState<PayoutFilter>("");

  const { data: summary, isLoading: summaryLoading } =
    useGetEarningsSummaryQuery();
  const { data: payouts, isLoading: payoutsLoading } = useGetMyPayoutsQuery(
    payoutFilter ? { status: payoutFilter } : {}
  );
  const { data: payments, isLoading: paymentsLoading } =
    useGetManagedPropertyPaymentsQuery(
      paymentFilter ? { status: paymentFilter } : {}
    );

  // Group payments by property
  const paymentsByProperty = (payments || []).reduce(
    (acc: Record<string, { property: { id: number; name: string }; payments: any[] }>, payment: any) => {
      const propId = payment.lease?.property?.id;
      const propName = payment.lease?.property?.name || "Unknown Property";
      if (!acc[propId]) {
        acc[propId] = { property: { id: propId, name: propName }, payments: [] };
      }
      acc[propId].payments.push(payment);
      return acc;
    },
    {}
  );

  if (summaryLoading) {
    return (
      <div className="p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-48 bg-muted rounded" />
          <div className="grid grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-24 bg-muted rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const statusColor = (status: string) => {
    switch (status) {
      case "Paid":
      case "Completed":
        return "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400";
      case "Pending":
      case "Sent":
        return "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400";
      case "Overdue":
      case "Failed":
        return "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400";
      case "PartiallyPaid":
        return "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400";
      default:
        return "bg-gray-100 text-gray-700 dark:bg-gray-900/30 dark:text-gray-400";
    }
  };

  return (
    <div className="p-8">
      <Header title="Earnings" subTitle="Tenant payments and your payout history" />

      {/* Summary Cards */}
      <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 bg-card border border-border rounded-xl">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-primary/10 rounded-lg">
              <TrendingUp className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total Earnings</p>
              <p className="text-xl font-bold text-foreground">
                {formatCurrency(summary?.totalEarnings || 0)}
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 bg-card border border-border rounded-xl">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-green-100 dark:bg-green-900/30 rounded-lg">
              <CheckCircle className="h-5 w-5 text-green-600" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Completed Payouts</p>
              <p className="text-xl font-bold text-foreground">
                {formatCurrency(summary?.completedPayouts || 0)}
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 bg-card border border-border rounded-xl">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-yellow-100 dark:bg-yellow-900/30 rounded-lg">
              <Clock className="h-5 w-5 text-yellow-600" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Pending Payouts</p>
              <p className="text-xl font-bold text-foreground">
                {formatCurrency(summary?.pendingPayouts || 0)}
              </p>
            </div>
          </div>
        </div>

        <div className="p-5 bg-card border border-border rounded-xl">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
              <Receipt className="h-5 w-5 text-blue-600" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Tenant Payments</p>
              <p className="text-xl font-bold text-foreground">
                {(payments || []).filter((p: any) => p.paymentStatus === "Paid").length}{" "}
                <span className="text-sm font-normal text-muted-foreground">paid</span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-8 flex gap-1 border-b border-border">
        <button
          onClick={() => setActiveTab("payments")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "payments"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Users className="h-4 w-4 inline mr-1.5 -mt-0.5" />
          Tenant Payments
        </button>
        <button
          onClick={() => setActiveTab("payouts")}
          className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "payouts"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <ArrowDownUp className="h-4 w-4 inline mr-1.5 -mt-0.5" />
          Your Payouts
        </button>
      </div>

      {/* Tenant Payments Tab */}
      {activeTab === "payments" && (
        <div className="mt-4">
          {/* Filter */}
          <div className="flex gap-2 mb-4 flex-wrap">
            {(["", "Paid", "Pending", "Overdue", "PartiallyPaid"] as PaymentFilter[]).map(
              (f) => (
                <button
                  key={f || "all"}
                  onClick={() => setPaymentFilter(f)}
                  className={`px-3 py-1.5 text-xs rounded-full font-medium transition-colors ${
                    paymentFilter === f
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  {f || "All"}
                </button>
              )
            )}
          </div>

          {paymentsLoading ? (
            <div className="animate-pulse space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 bg-muted rounded-xl" />
              ))}
            </div>
          ) : Object.keys(paymentsByProperty).length === 0 ? (
            <div className="text-center py-12 bg-muted/50 rounded-xl">
              <DollarSign className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
              <p className="text-muted-foreground">No tenant payments found.</p>
            </div>
          ) : (
            <div className="space-y-6">
              {Object.values(paymentsByProperty).map(
                (group: any) => (
                  <div key={group.property.id}>
                    <div className="flex items-center gap-2 mb-3">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      <h4 className="font-semibold text-foreground">
                        {group.property.name}
                      </h4>
                      <span className="text-xs text-muted-foreground">
                        ({group.payments.length} payment{group.payments.length !== 1 ? "s" : ""})
                      </span>
                    </div>
                    <div className="space-y-2">
                      {group.payments.map((payment: any) => (
                        <div
                          key={payment.id}
                          className="flex items-center justify-between p-4 bg-card border border-border rounded-xl"
                        >
                          <div>
                            <p className="font-medium text-foreground">
                              {payment.lease?.tenant?.name || "Unknown Tenant"}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              Due: {new Date(payment.dueDate).toLocaleDateString()}
                              {payment.paymentDate &&
                                ` | Paid: ${new Date(payment.paymentDate).toLocaleDateString()}`}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="font-semibold text-foreground">
                              {formatCurrency(payment.amountPaid)} / {formatCurrency(payment.amountDue)}
                            </p>
                            <span
                              className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor(
                                payment.paymentStatus
                              )}`}
                            >
                              {payment.paymentStatus}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      )}

      {/* Payouts Tab */}
      {activeTab === "payouts" && (
        <div className="mt-4">
          {/* Filter */}
          <div className="flex gap-2 mb-4 flex-wrap">
            {(["", "Pending", "Sent", "Completed", "Failed"] as PayoutFilter[]).map(
              (f) => (
                <button
                  key={f || "all"}
                  onClick={() => setPayoutFilter(f)}
                  className={`px-3 py-1.5 text-xs rounded-full font-medium transition-colors ${
                    payoutFilter === f
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                  }`}
                >
                  {f || "All"}
                </button>
              )
            )}
          </div>

          {payoutsLoading ? (
            <div className="animate-pulse space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-16 bg-muted rounded-xl" />
              ))}
            </div>
          ) : !payouts || payouts.length === 0 ? (
            <div className="text-center py-12 bg-muted/50 rounded-xl">
              <DollarSign className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
              <p className="text-muted-foreground">No payouts yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {payouts.map((payout: any) => (
                <div
                  key={payout.id}
                  className="flex items-center justify-between p-4 bg-card border border-border rounded-xl"
                >
                  <div>
                    <p className="font-medium text-foreground">
                      {payout.feeType.charAt(0).toUpperCase() +
                        payout.feeType.slice(1)}{" "}
                      — {payout.payment?.lease?.property?.name ||
                        payout.booking?.property?.name ||
                        "N/A"}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {new Date(payout.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold text-foreground">
                      {formatCurrency(payout.amount)}
                    </p>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor(
                        payout.status
                      )}`}
                    >
                      {payout.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default EarningsPage;
