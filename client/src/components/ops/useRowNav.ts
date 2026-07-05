"use client";

// Keyboard-first list navigation for ops queue pages. Arrow keys (or j/k)
// move a highlight through the rows; Enter fires the page's chosen action
// for the highlighted row (we use it to toggle bulk selection — never a
// destructive action). Inactive while typing in a field or while the ⌘K
// command bar is open (it sets document.body.dataset.opsCmdk).

import { useEffect, useRef, useState } from "react";

const isTyping = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  if (!t) return false;
  const tag = t.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable;
};

export function useRowNav(count: number, onEnter?: (index: number) => void) {
  const [active, setActive] = useState(-1);
  const activeRef = useRef(active);
  activeRef.current = active;

  // Clamp when the list shrinks (filter change, page change).
  useEffect(() => {
    setActive((i) => (i >= count ? count - 1 : i));
  }, [count]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (count === 0 || isTyping(e.target) || document.body.dataset.opsCmdk) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        setActive((i) => Math.min(i + 1, count - 1));
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
      } else if (e.key === "Escape") {
        setActive(-1);
      } else if (e.key === "Enter" && onEnter && activeRef.current >= 0) {
        e.preventDefault();
        onEnter(activeRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [count, onEnter]);

  // Keep the highlighted row in view.
  useEffect(() => {
    if (active < 0) return;
    document
      .querySelector(`[data-rownav="${active}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [active]);

  /** Spread onto each row: highlight ring + data attribute for scrolling. */
  const rowProps = (index: number) => ({
    "data-rownav": index,
    onMouseEnter: () => setActive(index),
    className: index === active ? "ring-2 ring-primary-500/50 ring-offset-1 ring-offset-background" : "",
  });

  return { active, setActive, rowProps };
}
