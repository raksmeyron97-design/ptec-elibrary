"use client";

// components/ui/home/PopularTabs.tsx
//
// The tablist over the Popular shelf: Popular / New this week / Recently
// added / Most downloaded. The panels are rendered on the SERVER
// (PopularShelf) and arrive as children; this island only decides which one
// shows. Before hydration the first panel is the visible one, so a reader
// without JavaScript still sees the shelf.
//
// Accessibility contract (WAI-ARIA APG, Tabs pattern), carried over from the
// BookShowcaseTabs it replaces:
//   • ONE tab in the tab order at a time (tabIndex -1 on the others); Arrow
//     keys move between tabs, Home/End jump to the ends.
//   • Activation is automatic — switching is instant and local.
//   • One panel per tab, each labelled by its tab; the inactive ones are
//     `hidden`, so their covers (lazy next/image) are not fetched until shown.

import { useCallback, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export type PopularTab = {
  id: string;
  label: string;
  panel: ReactNode;
};

export default function PopularTabs({ label, tabs }: { label: string; tabs: PopularTab[] }) {
  const baseId = useId();
  const [active, setActive] = useState(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>) => {
      const last = tabs.length - 1;
      let next: number | null = null;
      if (event.key === "ArrowRight") next = active === last ? 0 : active + 1;
      else if (event.key === "ArrowLeft") next = active === 0 ? last : active - 1;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = last;
      if (next === null) return;
      event.preventDefault();
      setActive(next);
      tabRefs.current[next]?.focus();
    },
    [active, tabs.length],
  );

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        className="-mx-[var(--page-gutter)] mb-7 flex gap-6 overflow-x-auto border-b border-divider px-[var(--page-gutter)] [scrollbar-width:none] sm:mx-0 sm:gap-8 sm:px-0"
      >
        {tabs.map((tab, i) => {
          const selected = i === active;
          return (
            <button
              key={tab.id}
              ref={(node) => {
                tabRefs.current[i] = node;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(i)}
              onKeyDown={onKeyDown}
              // A 2px gold rule under the selected tab, drawn over the row's
              // hairline. Selection is also carried by weight and colour.
              className={`about-wrap -mb-px min-h-11 shrink-0 cursor-pointer whitespace-nowrap border-b-2 pb-3 pt-2 text-[15px] transition-colors ${
                selected
                  ? "border-accent font-semibold text-brand"
                  : "border-transparent font-medium text-text-muted hover:text-text-heading"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {tabs.map((tab, i) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${baseId}-panel-${tab.id}`}
          aria-labelledby={`${baseId}-tab-${tab.id}`}
          hidden={i !== active}
          // Focusable so a keyboard user can reach the panel straight from
          // the tablist, per the APG (its first stop may not be a link when a
          // shelf is empty).
          tabIndex={0}
          className="rounded-lg"
        >
          {tab.panel}
        </div>
      ))}
    </div>
  );
}
