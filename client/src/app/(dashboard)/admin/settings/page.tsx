"use client";

import RequireAdminTier from "@/components/RequireAdminTier";
import {
  useGetPlatformSettingsQuery,
  useUpdatePlatformSettingMutation,
} from "@/state/api";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Settings as SettingsIcon, Save } from "lucide-react";

const EDITABLE_KEYS = [
  { key: "lawyerName", label: "Lawyer Name", placeholder: "Barr. Funmi Adeniyi" },
  { key: "lawyerBarNumber", label: "Lawyer Bar Number", placeholder: "NBA/2014/001234" },
] as const;

const AdminSettingsPage = () => {
  const { data: settings, isLoading } = useGetPlatformSettingsQuery();
  const [update, { isLoading: saving }] = useUpdatePlatformSettingMutation();
  const [draft, setDraft] = useState<Record<string, string>>({});

  useEffect(() => {
    if (settings) {
      setDraft({
        lawyerName: settings.lawyerName ?? "",
        lawyerBarNumber: settings.lawyerBarNumber ?? "",
      });
    }
  }, [settings]);

  const onSave = async (key: string) => {
    await update({ key, value: draft[key] ?? "" }).unwrap().catch(() => {});
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <SettingsIcon className="w-6 h-6" /> Platform Settings
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          Edits here apply only to leases generated after the change. Existing leases keep their snapshot.
        </p>
      </div>

      {isLoading ? (
        <div className="py-12 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-primary-700 border-t-transparent rounded-full animate-spin" />
        </div>
      ) : (
        <div className="bg-card border border-border/50 rounded-xl divide-y divide-border/50">
          {EDITABLE_KEYS.map((field) => (
            <div key={field.key} className="p-5">
              <label className="text-sm font-medium text-foreground">{field.label}</label>
              <p className="text-xs text-muted-foreground mt-0.5 mb-3">key: <span className="font-mono">{field.key}</span></p>
              <div className="flex gap-2">
                <input
                  value={draft[field.key] ?? ""}
                  placeholder={field.placeholder}
                  onChange={(e) => setDraft((d) => ({ ...d, [field.key]: e.target.value }))}
                  className="flex-1 px-3 py-2 text-sm rounded-lg border border-border/50 bg-background"
                />
                <Button
                  onClick={() => onSave(field.key)}
                  disabled={saving || draft[field.key] === settings?.[field.key]}
                  className="bg-primary-700 text-white rounded-lg"
                >
                  <Save className="w-4 h-4 mr-1" /> Save
                </Button>
              </div>
            </div>
          ))}

          <div className="p-5">
            <label className="text-sm font-medium text-foreground">Lawyer Stamp Image</label>
            <p className="text-xs text-muted-foreground mt-0.5 mb-3">
              Stamp uploads have a dedicated endpoint with file scanning. Use the existing stamp manager rather than
              setting <span className="font-mono">lawyerStampUrl</span> directly.
            </p>
            {settings?.lawyerStampUrl && (
              <img
                src={settings.lawyerStampUrl}
                alt="Current lawyer stamp"
                className="w-32 h-32 object-contain rounded-lg border border-border/50 bg-background"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const AdminSettingsPageGuarded = () => (
  <RequireAdminTier allowed={["SuperAdmin"]}>
    <AdminSettingsPage />
  </RequireAdminTier>
);

export default AdminSettingsPageGuarded;
