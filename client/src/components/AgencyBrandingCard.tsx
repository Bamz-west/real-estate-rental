"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  useGetMySubscriptionQuery,
  useUploadAgencyLogoMutation,
  useUpdateManagerSettingsMutation,
} from "@/state/api";
import { Building2, Lock, Upload, Sparkles, ArrowRight, Check } from "lucide-react";

const PRESET_COLORS = ["#2563eb", "#7c3aed", "#0891b2", "#059669", "#d97706", "#dc2626", "#db2777", "#475569"];

const AgencyBrandingCard = ({ manager, cognitoId }: { manager: any; cognitoId?: string }) => {
  const { data: subscription } = useGetMySubscriptionQuery();
  const [uploadLogo, { isLoading: uploading }] = useUploadAgencyLogoMutation();
  const [updateManager, { isLoading: saving }] = useUpdateManagerSettingsMutation();
  const fileRef = useRef<HTMLInputElement>(null);

  const hasBranding = subscription?.tierConfig?.hasAgencyBranding === true;
  const [brandColor, setBrandColor] = useState<string>(manager?.agencyBrandColor || PRESET_COLORS[0]);

  const logoUrl = manager?.agencyLogoUrl as string | undefined;
  const agencyName = manager?.agencyName as string | undefined;

  const handleLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !cognitoId) return;
    const fd = new FormData();
    fd.append("agencyLogo", file);
    await uploadLogo({ cognitoId, formData: fd });
  };

  const saveColor = async (color: string) => {
    if (!cognitoId) return;
    setBrandColor(color);
    await updateManager({ cognitoId, agencyBrandColor: color } as any);
  };

  return (
    <div className="bg-card border border-border rounded-xl p-6 max-w-2xl mx-auto mt-6">
      <div className="flex items-center justify-between mb-1">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <Building2 className="w-5 h-5 text-primary-600" /> Agency branding
        </h2>
        {!hasBranding && (
          <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
            <Lock className="w-3.5 h-3.5" /> Agency plan
          </span>
        )}
      </div>
      <p className="text-sm text-muted-foreground mb-5">Show your agency&apos;s logo and accent colour on your listings.</p>

      {!hasBranding ? (
        <div className="relative overflow-hidden rounded-xl border border-border/50 bg-muted/20 p-6 text-center">
          <div className="w-11 h-11 mx-auto mb-3 rounded-xl bg-gradient-to-br from-primary-500 to-primary-700 flex items-center justify-center">
            <Lock className="w-5 h-5 text-white" />
          </div>
          <p className="text-sm font-medium text-foreground mb-1">Branding is an Agency feature</p>
          <p className="text-xs text-muted-foreground mb-4 max-w-xs mx-auto">Upgrade to Agency or Enterprise to put your logo and colours on every listing you manage.</p>
          <Link href="/managers/subscription" className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-700 text-white text-sm font-semibold hover:bg-primary-800 transition-colors">
            <Sparkles className="w-4 h-4" /> View plans <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Logo */}
          <div>
            <p className="text-sm font-medium text-foreground mb-2">Agency logo</p>
            <div className="flex items-center gap-4">
              <div className="relative w-20 h-20 rounded-xl border border-border bg-muted overflow-hidden flex items-center justify-center shrink-0">
                {logoUrl ? (
                  <Image src={logoUrl} alt="Agency logo" fill className="object-contain p-2" sizes="80px" />
                ) : (
                  <Building2 className="w-8 h-8 text-muted-foreground/40" />
                )}
              </div>
              <div>
                <input ref={fileRef} type="file" accept="image/*" onChange={handleLogo} className="hidden" />
                <button onClick={() => fileRef.current?.click()} disabled={uploading}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors disabled:opacity-60">
                  <Upload className="w-4 h-4" /> {uploading ? "Uploading…" : logoUrl ? "Replace logo" : "Upload logo"}
                </button>
                <p className="text-xs text-muted-foreground mt-1.5">PNG or JPG, square works best.</p>
              </div>
            </div>
          </div>

          {/* Brand colour */}
          <div>
            <p className="text-sm font-medium text-foreground mb-2">Accent colour</p>
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_COLORS.map((c) => (
                <button key={c} onClick={() => saveColor(c)} disabled={saving}
                  aria-label={`Set accent ${c}`}
                  className="w-8 h-8 rounded-full border-2 flex items-center justify-center transition-transform hover:scale-110"
                  style={{ background: c, borderColor: brandColor === c ? "var(--foreground)" : "transparent" }}>
                  {brandColor === c && <Check className="w-4 h-4 text-white" />}
                </button>
              ))}
            </div>
          </div>

          {/* Preview */}
          <div>
            <p className="text-sm font-medium text-foreground mb-2">Preview</p>
            <div className="rounded-xl border border-border overflow-hidden">
              <div className="h-1.5" style={{ background: brandColor }} />
              <div className="flex items-center gap-3 p-3">
                <div className="relative w-9 h-9 rounded-lg bg-muted overflow-hidden flex items-center justify-center shrink-0">
                  {logoUrl ? <Image src={logoUrl} alt="" fill className="object-contain p-1" sizes="36px" /> : <Building2 className="w-4 h-4 text-muted-foreground" />}
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">{agencyName || "Your Agency"}</p>
                  <p className="text-xs text-muted-foreground">Managing agent</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AgencyBrandingCard;
