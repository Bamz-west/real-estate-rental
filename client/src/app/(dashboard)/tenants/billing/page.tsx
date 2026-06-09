"use client";

import {
  useGetTenantLeasesQuery,
  useInitiatePaymentMutation,
  useGetAuthUserQuery,
  useGetFinancialActivityQuery,
} from "@/state/api";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  CreditCard,
  Clock,
  CheckCircle,
  AlertCircle,
  Receipt,
  Calendar,
  Home,
  Download,
  FileText,
} from "lucide-react";
import Header from "@/components/Header";
import { motion } from "framer-motion";
import { downloadWithAuth } from "@/lib/utils";

const categoryLabel: Record<string, string> = {
  application_fee: "Application Fee",
  move_in: "Move-In Payment",
  rent: "Rent",
  booking: "Shortlet Booking",
  refund: "Refund",
  payout: "Payout",
};

const statusConfig: Record<string, { bg: string; text: string; icon: typeof CheckCircle }> = {
  Paid: { bg: "bg-emerald-50", text: "text-emerald-700", icon: CheckCircle },
  Pending: { bg: "bg-amber-50", text: "text-amber-700", icon: Clock },
  Overdue: { bg: "bg-rose-50", text: "text-rose-700", icon: AlertCircle },
  PartiallyPaid: { bg: "bg-blue-50", text: "text-blue-700", icon: CreditCard },
};

const BillingPage = () => {
  const { data: authUser } = useGetAuthUserQuery();
  const { data: leases = [], isLoading } = useGetTenantLeasesQuery();
  const { data: activity = [] } = useGetFinancialActivityQuery();
  const [initiatePayment] = useInitiatePaymentMutation();
  const [payingId, setPayingId] = useState<number | null>(null);

  const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL;
  // History = every processed money event (app fee, move-in, paid rent, refund).
  const history = activity.filter(
    (e) => e.status !== "Pending" && e.status !== "Overdue"
  );

  const handlePay = async (paymentId: number) => {
    setPayingId(paymentId);
    try {
      const result = await initiatePayment(paymentId).unwrap();
      if (result.authorization_url) {
        window.location.href = result.authorization_url;
      }
    } catch {
      setPayingId(null);
    }
  };

  if (isLoading)
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
      </div>
    );

  // Flatten all payments with lease/property info
  const allPayments = leases.flatMap((lease: any) =>
    (lease.payments || []).map((p: any) => ({
      ...p,
      propertyName: lease.property?.name,
      propertyId: lease.property?.id,
      leaseRent: lease.rent,
    }))
  );

  const pendingPayments = allPayments.filter(
    (p: any) => p.paymentStatus === "Pending" || p.paymentStatus === "Overdue"
  );
  const paidPayments = allPayments.filter((p: any) => p.paymentStatus === "Paid");

  const totalDue = pendingPayments.reduce((sum: number, p: any) => sum + (p.amountDue - p.amountPaid), 0);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <Header title="Billing & Payments" subTitle="View and pay your rent, track payment history" />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center">
              <AlertCircle className="w-5 h-5 text-rose-600" />
            </div>
            <p className="text-sm text-muted-foreground">Total Due</p>
          </div>
          <p className="text-2xl font-bold text-foreground">
            {"\u20A6"}{totalDue.toLocaleString()}
          </p>
        </div>

        <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center">
              <Clock className="w-5 h-5 text-amber-600" />
            </div>
            <p className="text-sm text-muted-foreground">Pending</p>
          </div>
          <p className="text-2xl font-bold text-foreground">{pendingPayments.length}</p>
        </div>

        <div className="bg-card rounded-2xl border border-border/50 shadow-sm p-5">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center">
              <CheckCircle className="w-5 h-5 text-emerald-600" />
            </div>
            <p className="text-sm text-muted-foreground">Paid</p>
          </div>
          <p className="text-2xl font-bold text-foreground">{paidPayments.length}</p>
        </div>
      </div>

      {/* Pending Payments */}
      {pendingPayments.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Due Payments</h3>
          {pendingPayments.map((payment: any, i: number) => {
            const status = statusConfig[payment.paymentStatus] || statusConfig.Pending;
            const StatusIcon = status.icon;
            const isOverdue = payment.paymentStatus === "Overdue";

            return (
              <motion.div
                key={payment.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className={`bg-card rounded-2xl border shadow-sm p-5 ${
                  isOverdue ? "border-rose-200" : "border-border/50"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Home className="w-4 h-4 text-muted-foreground" />
                      <p className="font-semibold text-foreground truncate">{payment.propertyName}</p>
                    </div>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        Due {new Date(payment.dueDate).toLocaleDateString()}
                      </span>
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium ${status.bg} ${status.text}`}>
                        <StatusIcon className="w-3 h-3" />
                        {payment.paymentStatus}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <p className="text-xl font-bold text-foreground">
                      {"\u20A6"}{(payment.amountDue - payment.amountPaid).toLocaleString()}
                    </p>
                    <Button
                      onClick={() => handlePay(payment.id)}
                      disabled={payingId === payment.id}
                      className="bg-primary-700 text-white rounded-xl hover:bg-primary-800 px-6"
                    >
                      {payingId === payment.id ? (
                        <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <>
                          <CreditCard className="w-4 h-4 mr-1.5" /> Pay Now
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Payment History \u2014 unified across fees, move-in, rent and refunds */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">Payment History</h3>
        {history.length === 0 ? (
          <div className="bg-card rounded-2xl border border-border/50 p-16 text-center">
            <Receipt className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground text-sm">No payment history yet</p>
          </div>
        ) : (
          history.map((entry, i) => {
            const isRefund = entry.category === "refund";
            return (
              <motion.div
                key={entry.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="bg-card rounded-2xl border border-border/50 shadow-sm p-5"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium bg-primary-50 text-primary-700 dark:bg-primary-950/40 dark:text-primary-300">
                        <FileText className="w-3 h-3" />
                        {categoryLabel[entry.category] || entry.title}
                      </span>
                      {entry.propertyName && (
                        <p className="font-medium text-foreground truncate">{entry.propertyName}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-sm text-muted-foreground mt-1">
                      <span>{new Date(entry.date).toLocaleDateString()}</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs font-medium bg-emerald-50 text-emerald-700">
                        <CheckCircle className="w-3 h-3" /> {entry.status}
                      </span>
                      {entry.receipt && apiBase && (
                        <button
                          onClick={() =>
                            downloadWithAuth(
                              `${apiBase}/payments/receipt/${entry.receipt!.type}/${entry.receipt!.refId}`,
                              `${entry.receipt!.type}-${entry.receipt!.refId}.pdf`
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:underline"
                        >
                          <Download className="w-3 h-3" /> Receipt
                        </button>
                      )}
                    </div>
                  </div>
                  <p className={`font-semibold ${isRefund ? "text-emerald-600" : "text-foreground"}`}>
                    {isRefund ? "+" : ""}{"\u20A6"}{entry.amount.toLocaleString()}
                  </p>
                </div>
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default BillingPage;
