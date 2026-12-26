"use client";

// One row for "what am I looking at": every kind of record, the Physical
// library, and the text inside documents. It replaces the scope buttons and
// the type chips that used to stand in two rows. Every tab is a LINK — each is
// a different search with its own address, and it works without JavaScript —
// so this is navigation with one aria-current, not an ARIA tablist.

import { useEffect, useRef } from "react";
import { Link } from "@/i18n/navigation";
import { Bone } from "./SearchBones";
import { MARKER, useGlidingMarker } from "@/lib/motion/use-gliding-marker";

export type SearchTab = {
  id: string;
  label: string;
  href: string;
  /** Unknown until an answer has covered this tab: a blank is honest where a 0 is not. */
  count: number | null;
  onNavigate?: () => void;
};

export default function SearchTabs({ label, tabs, active, live, waiting }: { label: string; tabs: SearchTab[]; active: string; live: boolean; waiting: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useGlidingMarker(ref, active, live);

  // On a phone the row scrolls: keep the current tab in it.
  useEffect(() => {
    const row = ref.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!row || !tab) return;
    const left = tab.offsetLeft - row.offsetLeft;
    if (left < row.scrollLeft || left + tab.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollTo({ left: left - 24 });
    }
  }, [active]);

  return (
    <nav ref={ref} aria-label={label} className="sr-tabs scroll-row">
      {tabs.map((tab) => {
        const current = tab.id === active;
        const inner = (
          <>
            {tab.label}
            {tab.count != null ? <em>{tab.count}</em> : waiting && <em><Bone w="20px" /></em>}
            {current && <i className="sr-marker" {...MARKER} />}
          </>
        );
        // Nothing there: say so (the 0) without offering a dead end.
        return tab.count === 0 && !current ? (
          <span key={tab.id} data-item={tab.id} className="sr-tab sr-tab--none">{inner}</span>
        ) : (
          <Link
            key={tab.id}
            data-item={tab.id}
            href={tab.href}
            prefetch={false}
            aria-current={current ? "true" : undefined}
            className="sr-tab"
            onClick={(e) => {
              // The parent navigates inside a transition, so the page can say
              // "working" at once; a modified click stays the browser's.
              if (!tab.onNavigate || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              tab.onNavigate();
            }}
          >
            {inner}
          </Link>
        );
      })}
    </nav>
  );
}
