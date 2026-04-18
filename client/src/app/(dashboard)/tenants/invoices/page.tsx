"use client";

import Header from "@/components/Header";
import { useGetMyInvoicesQuery, usePayMoveInInvoiceMutation, useVerifyMoveInPaymentQuery } from "@/state/api";
import { FileText, CheckCircle, Clock, CreditCard, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
  }).format(amount);

const InvoicesContent = () => {
  const { data: invoices, isLoading, refetch } = useGetMyInvoicesQuery();
  const [payMoveInInvoice] = usePayMoveInInvoiceMutation();
  const [payingId, setPayingId] = useState<number | null>(null);
  const searchParams = useSearchParams();
  const verifyRef = searchParams.get("verify_movein");

  // Handle Paystack callback — verify move-in payment
  const { data: verifyResult, isSuccess: verifySuccess, isError: verifyError } = useVerifyMoveInPaymentQuery(
    verifyRef!,
    { skip: !verifyRef }
  );

  useEffect(() => {
    if (verifySuccess && verifyResult) {
      toast.success("Move-in payment confirmed! Your lease has been created.");
      refetch();
      window.history.replaceState({}, "", window.location.pathname);
    }
    if (verifyError) {
      toast.error("Failed to verify move-in payment. Please contact support.");
    }
  }, [verifySuccess, verifyError]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePay = async (invoiceId: number) => {
    setPayingId(invoiceId);
    try {
      const result = await payMoveInInvoice(invoiceId).unwrap();
      window.location.href = result.authorization_url;
    } catch {
      toast.error("Failed to initiate payment. Please try again.");
      setPayingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-48 bg-muted rounded" />
          {[1, 2].map((i) => (
            <div key={i} className="h-40 bg-muted rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto">
      <Header title="Invoices" subTitle="Your move-in invoices and payments" />

      {!invoices || invoices.length === 0 ? (
        <div className="mt-8 text-center py-16 bg-muted/50 rounded-xl">
          <FileText className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No invoices yet.</p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {invoices.map((invoice: any) => {
            const propertyName =
              invoice.lease?.property?.name ||
              invoice.application?.property?.name ||
              "Property";
            const isPending = invoice.status !== "Paid";

            return (
              <div
                key={invoice.id}
                className="p-5 bg-card border border-border rounded-xl"
              >
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="font-semibold text-foreground">
                      {propertyName}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      Invoice #{invoice.id} —{" "}
                      {new Date(invoice.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {invoice.status === "Paid" ? (
                      <CheckCircle className="h-4 w-4 text-green-500" />
                    ) : (
                      <Clock className="h-4 w-4 text-yellow-500" />
                    )}
                    <span
                      className={`text-sm font-medium ${
                        invoice.status === "Paid"
                          ? "text-green-600"
                          : "text-yellow-600"
                      }`}
                    >
                      {invoice.status}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Rent</span>
                    <span className="text-foreground">
                      {formatCurrency(invoice.rentAmount)}
                    </span>
                  </div>
                  {invoice.securityDeposit && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Security Deposit
                      </span>
                      <span className="text-foreground">
                        {formatCurrency(invoice.securityDeposit)}
                      </span>
                    </div>
                  )}
                  {invoice.agencyFee && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Agency Fee</span>
                      <span className="text-foreground">
                        {formatCurrency(invoice.agencyFee)}
                      </span>
                    </div>
                  )}
                  {invoice.legalFee && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Legal Fee</span>
                      <span className="text-foreground">
                        {formatCurrency(invoice.legalFee)}
                      </span>
                    </div>
                  )}
                  {invoice.serviceFee && (
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Service Fee</span>
                      <span className="text-foreground">
                        {formatCurrency(invoice.serviceFee)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-border font-semibold">
                    <span>Total</span>
                    <span>{formatCurrency(invoice.totalAmount)}</span>
                  </div>
                </div>

                {isPending && (
                  <div className="mt-4 pt-3 border-t border-border/50">
                    <Button
                      onClick={() => handlePay(invoice.id)}
                      disabled={payingId === invoice.id}
                      className="w-full bg-primary-700 hover:bg-primary-800 text-white rounded-xl h-11"
                    >
                      {payingId === invoice.id ? (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      ) : (
                        <CreditCard className="w-4 h-4 mr-2" />
                      )}
                      Pay Move-In Invoice
                    </Button>
                  </div>
                )}

                {invoice.status === "Paid" && invoice.paidAt && (
                  <p className="mt-3 text-xs text-muted-foreground text-right">
                    Paid on {new Date(invoice.paidAt).toLocaleDateString()}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const InvoicesPage = () => (
  <Suspense
    fallback={
      <div className="p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-48 bg-muted rounded" />
          <div className="h-40 bg-muted rounded-xl" />
        </div>
      </div>
    }
  >
    <InvoicesContent />
  </Suspense>
);

export default InvoicesPage;
