"use client";

import { useVerifyPaymentQuery } from "@/state/api";
import { useSearchParams } from "next/navigation";
import { CheckCircle, XCircle, Loader2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Suspense } from "react";

function VerifyContent() {
  const searchParams = useSearchParams();
  const reference = searchParams.get("reference") || "";

  const { data, isLoading, isError } = useVerifyPaymentQuery(reference, {
    skip: !reference,
  });

  if (!reference) {
    return (
      <div className="text-center">
        <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
        <h1 className="text-2xl font-bold mb-2">Invalid Reference</h1>
        <p className="text-muted-foreground">No payment reference was provided.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="text-center">
        <Loader2 className="w-16 h-16 text-primary-700 mx-auto mb-4 animate-spin" />
        <h1 className="text-2xl font-bold mb-2">Verifying Payment...</h1>
        <p className="text-muted-foreground">Please wait while we confirm your payment.</p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="text-center">
        <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
        <h1 className="text-2xl font-bold mb-2">Verification Failed</h1>
        <p className="text-muted-foreground mb-6">
          We couldn&apos;t verify your payment. Please contact support if money was debited.
        </p>
        <Link href="/tenants/billing">
          <Button className="bg-primary-700 text-white rounded-xl">
            Go to Billing
          </Button>
        </Link>
      </div>
    );
  }

  const isSuccess = data.status === "success";

  return (
    <div className="text-center">
      {isSuccess ? (
        <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
      ) : (
        <XCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
      )}
      <h1 className="text-2xl font-bold mb-2">
        {isSuccess ? "Payment Successful!" : "Payment Not Completed"}
      </h1>
      <p className="text-muted-foreground mb-6">{data.message}</p>
      <Link href="/tenants/billing">
        <Button className="bg-primary-700 text-white rounded-xl">
          Go to Billing
        </Button>
      </Link>
    </div>
  );
}

export default function PaymentVerifyPage() {
  return (
    <div className="flex items-center justify-center min-h-[60vh] px-4">
      <Suspense
        fallback={
          <div className="text-center">
            <Loader2 className="w-16 h-16 text-primary-700 mx-auto mb-4 animate-spin" />
            <p className="text-muted-foreground">Loading...</p>
          </div>
        }
      >
        <VerifyContent />
      </Suspense>
    </div>
  );
}
