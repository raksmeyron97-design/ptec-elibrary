"use client";

// components/about/OnThisPage.tsx
//
// "On this page" for the About sub-pages, in the two shapes the redesign
// draws — the same two the book record page uses:
//   - `rail`: a vertical list in the sticky left column (desktop), the current
//     section marked by a 2px brand rule;
//   - `tabs`: a sticky, horizontally scrollable bar under the title block on a
//     phone, the current section underlined.
//
// The links are plain in-page anchors, so both work before (and without) the
// bundle; the client part only decides which one is current. It does that
// with ONE IntersectionObserver over the page's own section ids — no scroll
// handler — and keeps the active tab scrolled into view on a phone.

import { useEffect, useRef, useState } from "react";

export type OnThisPageItem = {
  id: string;
  label: string;
  /** A shorter label for the phone's tab bar, where width is scarce. */
  short?: string;
};

export default function OnThisPage({
  items,
  label,
  heading,
  variant,
}: {
  items: OnThisPageItem[];
  /** The navigation landmark's accessible name. */
  label: string;
  /** Visible heading above the rail (desktop only). */
  heading?: string;
  variant: "rail" | "tabs";
}) {
  const [active, setActive] = useState(items[0]?.id ?? "");
  const ids = items.map((item) => item.id).join(",");
  const activeRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    const targets = ids
      .split(",")
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (targets.length === 0 || typeof IntersectionObserver === "undefined") return;

    const visible = new Map<string, number>();
    // A section counts once its top passes ~140px from the viewport's top
    // (clears the phone's sticky header and tab bar) and until its bottom
    // leaves the upper 60% of the screen.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.set(entry.target.id, entry.boundingClientRect.top);
          else visible.delete(entry.target.id);
        }
        const atBottom =
          window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
        if (atBottom) {
          setActive(targets[targets.length - 1].id);
          return;
        }
        // The first section (in document order) that is in the band wins.
        const first = targets.find((t) => visible.has(t.id));
        if (first) setActive(first.id);
      },
      { rootMargin: "-140px 0px -40% 0px", threshold: 0 },
    );
    targets.forEach((t) => observer.observe(t));
    return () => observer.disconnect();
  }, [ids]);

  // Keep the current tab visible in the phone's scrolling bar by scrolling
  // the BAR, never the page. scrollIntoView scrolls every scrollable
  // ancestor, and while the phone header slides away this sticky bar moves,
  // so even `block: "nearest"` could nudge the page under a reader's finger
  // (or under a test's click) as the active section changed.
  useEffect(() => {
    if (variant !== "tabs") return;
    const el = activeRef.current;
    const bar = el?.parentElement?.parentElement;
    if (!el || !bar) return;
    const box = el.getBoundingClientRect();
    const barBox = bar.getBoundingClientRect();
    if (box.left >= barBox.left && box.right <= barBox.right) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bar.scrollTo({
      left: bar.scrollLeft + (box.left - barBox.left) - (barBox.width - box.width) / 2,
      behavior: reduce ? "auto" : "smooth",
    });
  }, [active, variant]);

  if (items.length === 0) return null;

  if (variant === "rail") {
    return (
      <nav aria-label={label} className="flex flex-col border-t border-divider pt-5 text-[13px]">
        {heading && <p className="mb-2 text-[12px] font-semibold text-text-muted">{heading}</p>}
        <ul className="flex flex-col">
          {items.map((item) => {
            const isActive = item.id === active;
            return (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  aria-current={isActive ? "location" : undefined}
                  className={`about-wrap block py-1.5 pl-3 leading-snug transition-colors hover:text-brand ${
                    isActive
                      ? "font-medium text-text-heading shadow-[inset_2px_0_0_var(--ptec-text-heading)]"
                      : "text-text-muted shadow-[inset_1px_0_0_var(--ptec-divider)]"
                  }`}
                >
                  {item.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  return (
    <nav
      aria-label={label}
      data-about-print="hide"
      className="under-topbar sticky top-[var(--ptec-sticky-top)] z-20 -mx-[var(--page-gutter)] border-y border-divider bg-bg-surface lg:hidden"
    >
      <ul className="flex gap-[22px] overflow-x-auto px-[var(--page-gutter)] text-[14px] font-medium [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((item) => {
          const isActive = item.id === active;
          return (
            <li key={item.id} className="shrink-0">
              <a
                ref={isActive ? activeRef : undefined}
                href={`#${item.id}`}
                aria-current={isActive ? "location" : undefined}
                className={`flex min-h-12 items-center whitespace-nowrap transition-colors ${
                  isActive
                    ? "text-brand shadow-[inset_0_-2px_0_var(--ptec-brand)]"
                    : "text-text-muted hover:text-text-heading"
                }`}
              >
                {item.short ?? item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
