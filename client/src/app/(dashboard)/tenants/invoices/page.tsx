"use client";

import Header from "@/components/Header";
import { useGetMyInvoicesQuery } from "@/state/api";
import { FileText, CheckCircle, Clock } from "lucide-react";

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 0,
  }).format(amount);

const InvoicesPage = () => {
  const { data: invoices, isLoading } = useGetMyInvoicesQuery();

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
    <div className="p-8">
      <Header title="Invoices" subTitle="Your move-in invoices" />

      {!invoices || invoices.length === 0 ? (
        <div className="mt-8 text-center py-16 bg-muted/50 rounded-xl">
          <FileText className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No invoices yet.</p>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {invoices.map((invoice: any) => (
            <div
              key={invoice.id}
              className="p-5 bg-card border border-border rounded-xl"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-semibold text-foreground">
                    {invoice.lease?.property?.name || "Property"}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    Invoice #{invoice.id} -{" "}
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
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default InvoicesPage;
