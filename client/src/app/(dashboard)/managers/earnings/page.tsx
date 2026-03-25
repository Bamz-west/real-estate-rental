"use client";

import Header from "@/components/Header";
import {
  useGetEarningsSummaryQuery,
  useGetMyPayoutsQuery,
} from "@/state/api";
import { DollarSign, TrendingUp, Clock, CheckCircle } from "lucide-react";

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
  }).format(amount);

const EarningsPage = () => {
  const { data: summary, isLoading: summaryLoading } =
    useGetEarningsSummaryQuery();
  const { data: payouts, isLoading: payoutsLoading } = useGetMyPayoutsQuery({});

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

  return (
    <div className="p-8">
      <Header title="Earnings" subTitle="Your payout history and summary" />

      {/* Summary Cards */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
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
              <p className="text-sm text-muted-foreground">Completed</p>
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
              <p className="text-sm text-muted-foreground">Pending</p>
              <p className="text-xl font-bold text-foreground">
                {formatCurrency(summary?.pendingPayouts || 0)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Payout History */}
      <div className="mt-8">
        <h3 className="font-semibold text-foreground mb-4">Payout History</h3>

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
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                      payout.status === "Completed"
                        ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                        : payout.status === "Failed"
                        ? "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                        : "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400"
                    }`}
                  >
                    {payout.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default EarningsPage;
