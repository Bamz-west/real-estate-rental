"use client";

import { useState } from "react";
import { Download, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchAuthSession } from "aws-amplify/auth";
import { toast } from "sonner";

// Self-service data portability (NDPR/GDPR). Streams the authenticated user's
// full data bundle from GET /account/export and saves it as a JSON file.

const isDevBypass = process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === "true";

async function authHeaders(): Promise<Record<string, string>> {
  if (isDevBypass && typeof window !== "undefined") {
    const raw = localStorage.getItem("dev_user");
    if (raw) {
      try {
        const u = JSON.parse(raw);
        return { "x-dev-user-id": u.id, "x-dev-user-role": u.role };
      } catch {
        /* fall through */
      }
    }
  }
  const session = await fetchAuthSession();
  const idToken = session.tokens?.idToken?.toString();
  return idToken ? { Authorization: `Bearer ${idToken}` } : {};
}

const DataPrivacyCard = () => {
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL}/account/export`, {
        headers: await authHeaders(),
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `havyn-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Your data export has been downloaded.");
    } catch (err: any) {
      toast.error(err?.message || "Could not export your data. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="mx-8 mb-4 border border-border rounded-xl overflow-hidden">
      <div className="bg-muted/40 px-5 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <h3 className="text-sm font-semibold">Your Data & Privacy</h3>
        </div>
      </div>
      <div className="p-5 flex items-start justify-between gap-4">
        <div>
          <p className="text-sm text-foreground">Download a copy of your data.</p>
          <p className="text-xs text-muted-foreground mt-1">
            Exports your profile, leases, payments, applications, bookings and
            activity as a JSON file (NDPR/GDPR data portability).
          </p>
        </div>
        <Button
          onClick={handleDownload}
          disabled={downloading}
          variant="outline"
          size="sm"
          className="rounded-xl shrink-0"
        >
          <Download className="w-3.5 h-3.5 mr-1.5" />
          {downloading ? "Preparing..." : "Download my data"}
        </Button>
      </div>
    </div>
  );
};

export default DataPrivacyCard;
