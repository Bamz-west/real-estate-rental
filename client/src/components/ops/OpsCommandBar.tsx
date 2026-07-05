"use client";

// ⌘K jump search for the Ops Console. One box that finds landlords,
// properties, tenants and leases in the agent's assigned book (scoped
// server-side in GET /ops/search) and jumps straight to them — no more
// tab-hopping + re-typing the same name into each queue's filter.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLazyGetOpsSearchQuery, OpsSearchHit, OpsSearchResults } from "@/state/api";
import { Search, Building, User, Contact, ScrollText, Loader2, CornerDownLeft } from "lucide-react";

const GROUPS: { key: keyof OpsSearchResults; label: string; icon: any }[] = [
  { key: "landlords", label: "Landlords", icon: Contact },
  { key: "properties", label: "Properties", icon: Building },
  { key: "tenants", label: "Tenants", icon: User },
  { key: "leases", label: "Leases", icon: ScrollText },
];

export default function OpsCommandBar() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [trigger, { data, isFetching }] = useLazyGetOpsSearchQuery();

  // Flatten grouped results into one keyboard-navigable list.
  const flat = useMemo(() => {
    if (!data) return [] as { hit: OpsSearchHit; group: string; icon: any }[];
    return GROUPS.flatMap((g) => (data[g.key] || []).map((hit) => ({ hit, group: g.label, icon: g.icon })));
  }, [data]);

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setActive(0);
    delete document.body.dataset.opsCmdk;
  }, []);

  const openBar = useCallback(() => {
    setOpen(true);
    // Tell useRowNav (list keyboard nav) to stand down while the bar is up.
    document.body.dataset.opsCmdk = "1";
    setTimeout(() => inputRef.current?.focus(), 0);
  }, []);

  // Global ⌘K / Ctrl-K shortcut.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open ? close() : openBar();
      } else if (e.key === "Escape" && open) {
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close, openBar]);

  // Debounced search.
  useEffect(() => {
    if (!open) return;
    const query = q.trim();
    if (query.length < 2) return;
    const t = setTimeout(() => trigger(query), 250);
    return () => clearTimeout(t);
  }, [q, open, trigger]);

  // Keep the active row visible.
  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-idx="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = useCallback(
    (hit: OpsSearchHit) => {
      close();
      router.push(hit.href);
    },
    [close, router]
  );

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && flat[active]) {
      e.preventDefault();
      go(flat[active].hit);
    }
  };

  const showResults = open && q.trim().length >= 2;
  const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform);

  return (
    <>
      {/* Trigger pill (also discoverable by mouse users) */}
      <button
        onClick={openBar}
        className="inline-flex items-center gap-2 rounded-xl border border-border/60 bg-background px-3 py-2 text-sm text-muted-foreground hover:text-foreground hover:border-border transition-colors"
        aria-label="Search everything (Cmd+K)"
      >
        <Search className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Search…</span>
        <kbd className="hidden sm:inline text-[10px] font-medium rounded border border-border/60 bg-muted px-1.5 py-0.5">
          {isMac ? "⌘K" : "Ctrl K"}
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 backdrop-blur-sm pt-[12vh] px-4"
          onClick={close}
          role="dialog"
          aria-modal="true"
          aria-label="Ops search"
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-border/60 bg-card shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 border-b border-border/50">
              {isFetching ? (
                <Loader2 className="w-4 h-4 animate-spin text-muted-foreground shrink-0" />
              ) : (
                <Search className="w-4 h-4 text-muted-foreground shrink-0" />
              )}
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => { setQ(e.target.value); setActive(0); }}
                onKeyDown={onInputKey}
                placeholder="Jump to a landlord, property, tenant or lease…"
                className="flex-1 bg-transparent py-3.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
              <kbd className="text-[10px] text-muted-foreground rounded border border-border/60 px-1.5 py-0.5 shrink-0">esc</kbd>
            </div>

            <div ref={listRef} className="max-h-[50vh] overflow-y-auto py-1.5">
              {!showResults ? (
                <p className="px-4 py-6 text-sm text-muted-foreground text-center">
                  Type at least 2 characters to search your book.
                </p>
              ) : flat.length === 0 && !isFetching ? (
                <p className="px-4 py-6 text-sm text-muted-foreground text-center">
                  No matches for &ldquo;{q.trim()}&rdquo;.
                </p>
              ) : (
                (() => {
                  let idx = -1;
                  return GROUPS.map((g) => {
                    const hits = data?.[g.key] || [];
                    if (hits.length === 0) return null;
                    return (
                      <div key={g.key}>
                        <p className="px-4 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {g.label}
                        </p>
                        {hits.map((hit) => {
                          idx += 1;
                          const i = idx;
                          const isActive = i === active;
                          return (
                            <button
                              key={`${hit.type}-${hit.id}`}
                              data-idx={i}
                              onClick={() => go(hit)}
                              onMouseMove={() => setActive(i)}
                              className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                                isActive ? "bg-primary-50 dark:bg-primary-950/40" : ""
                              }`}
                            >
                              <g.icon className="w-4 h-4 text-muted-foreground shrink-0" />
                              <span className="min-w-0 flex-1">
                                <span className="block text-sm font-medium text-foreground truncate">{hit.title}</span>
                                <span className="block text-xs text-muted-foreground truncate">{hit.subtitle}</span>
                              </span>
                              {isActive && <CornerDownLeft className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    );
                  });
                })()
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
