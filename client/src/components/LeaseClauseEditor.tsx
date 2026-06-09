"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useGetLeaseClausesQuery,
  useUpdateLeaseClausesMutation,
  LeaseClauseCatalog,
} from "@/state/api";
import { Button } from "@/components/ui/button";
import { Lock, Plus, Trash2, FileText, Loader2, Save } from "lucide-react";

type Category = "tenant" | "landlord" | "general";
const categoryLabels: Record<Category, string> = {
  tenant: "Tenant Covenants",
  landlord: "Landlord Covenants",
  general: "General Provisions",
};

const LeaseClauseEditor = ({ propertyId }: { propertyId: number }) => {
  const { data, isLoading } = useGetLeaseClausesQuery(propertyId);
  const [save, { isLoading: saving }] = useUpdateLeaseClausesMutation();

  // Local working copy: which default keys are excluded + the custom clauses.
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [custom, setCustom] = useState<LeaseClauseCatalog["custom"]>([]);
  const [newCategory, setNewCategory] = useState<Category>("tenant");
  const [newText, setNewText] = useState("");

  useEffect(() => {
    if (data) {
      setExcluded(new Set(data.defaults.filter((d) => d.excluded).map((d) => d.key)));
      setCustom(data.custom);
    }
  }, [data]);

  const defaultsByCategory = useMemo(() => {
    const map: Record<Category, LeaseClauseCatalog["defaults"]> = { tenant: [], landlord: [], general: [] };
    data?.defaults.forEach((d) => map[d.category as Category].push(d));
    return map;
  }, [data]);

  const toggle = (key: string, isCore: boolean) => {
    if (isCore) return;
    setExcluded((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const addCustom = () => {
    const text = newText.trim();
    if (!text) return;
    setCustom((prev) => [...prev, { category: newCategory, text }]);
    setNewText("");
  };

  const onSave = () => {
    save({
      id: propertyId,
      excludedClauseKeys: Array.from(excluded),
      customLeaseClauses: custom,
    });
  };

  if (isLoading)
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-primary-50 dark:bg-primary-950/40 flex items-center justify-center shrink-0">
          <FileText className="w-5 h-5 text-primary-700 dark:text-primary-300" />
        </div>
        <div>
          <h3 className="text-base font-semibold text-foreground">Tenancy Agreement Clauses</h3>
          <p className="text-sm text-muted-foreground">
            Tailor the agreement for this property. Uncheck a clause to remove it, or add your own.
            Mandatory clauses are locked for legal compliance. Changes apply to leases created from now on.
          </p>
        </div>
      </div>

      {(["tenant", "landlord", "general"] as Category[]).map((cat) => (
        <div key={cat} className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">{categoryLabels[cat]}</p>

          {defaultsByCategory[cat].map((c) => {
            const isOn = !excluded.has(c.key);
            return (
              <label
                key={c.key}
                className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${
                  c.isCore ? "border-border/60 bg-muted/30" : "border-border/60 hover:bg-accent/40 cursor-pointer"
                } ${!isOn ? "opacity-50" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={isOn}
                  disabled={c.isCore}
                  onChange={() => toggle(c.key, c.isCore)}
                  className="mt-0.5 h-4 w-4 accent-primary-600"
                />
                <span className="text-sm text-foreground flex-1">{c.text}</span>
                {c.isCore && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground shrink-0">
                    <Lock className="w-3 h-3" /> Required
                  </span>
                )}
              </label>
            );
          })}

          {custom
            .map((c, idx) => ({ c, idx }))
            .filter(({ c }) => c.category === cat)
            .map(({ c, idx }) => (
              <div key={`custom-${idx}`} className="flex items-start gap-3 rounded-xl border border-primary-200 dark:border-primary-900 bg-primary-50/40 dark:bg-primary-950/20 p-3">
                <span className="mt-0.5 text-[11px] font-medium text-primary-700 dark:text-primary-300 shrink-0">Custom</span>
                <span className="text-sm text-foreground flex-1">{c.text}</span>
                <button
                  onClick={() => setCustom((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-muted-foreground hover:text-rose-600 shrink-0"
                  aria-label="Remove clause"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
        </div>
      ))}

      {/* Add a custom clause */}
      <div className="rounded-xl border border-border/60 p-4 space-y-3">
        <p className="text-sm font-medium text-foreground">Add a custom clause</p>
        <div className="flex flex-wrap gap-2">
          {(["tenant", "landlord", "general"] as Category[]).map((cat) => (
            <button
              key={cat}
              onClick={() => setNewCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                newCategory === cat
                  ? "bg-primary-600 text-white"
                  : "bg-muted text-muted-foreground hover:bg-accent"
              }`}
            >
              {categoryLabels[cat]}
            </button>
          ))}
        </div>
        <textarea
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          rows={2}
          placeholder="e.g. The Tenant shall keep the shared garden tidy."
          className="w-full rounded-lg border border-border bg-background p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-300"
        />
        <Button
          onClick={addCustom}
          disabled={!newText.trim()}
          variant="outline"
          className="rounded-xl"
        >
          <Plus className="w-4 h-4 mr-1.5" /> Add Clause
        </Button>
      </div>

      <Button
        onClick={onSave}
        disabled={saving}
        className="bg-primary-700 text-white rounded-xl hover:bg-primary-800 h-11 px-6"
      >
        {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <><Save className="w-4 h-4 mr-2" /> Save Clauses</>}
      </Button>
    </div>
  );
};

export default LeaseClauseEditor;
