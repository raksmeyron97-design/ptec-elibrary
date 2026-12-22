"use client";

// The record's "On this page", in the two shapes the book page and the About
// pages draw:
//   - `rail`: the vertical list in the sticky left column (desktop), the
//     current section marked by a 2px brand rule;
//   - `tabs`: the sticky, horizontally scrollable text tabs under the reading
//     action on a phone — the only place the index is mounted there.
//
// The caller lists only sections this record has, so no
// anchor points at an empty heading. The active marker answers "which heading
// did I last scroll past?", measured from element tops — intersection alone
// picks the wrong section after a jump, because the tall section above the
// target still intersects the viewport.
//
// Smooth scrolling is CSS (`scroll-behavior` on the page, `scroll-mt` on the
// targets), so it honours prefers-reduced-motion with no code here.

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { localizeDigits } from "@/components/ui/theses/record/display";

export type SectionNavItem = {
  id: string;
  label: string;
  /** A shorter label for the phone's tabs ("Cite" for "Cite this article"). */
  short?: string;
  count?: number;
};

function useActiveSection(ids: string[]): string {
  const [active, setActive] = useState(ids[0] ?? "");
  const key = ids.join(",");

  useEffect(() => {
    const list = key.split(",").filter(Boolean);
    // Below the phone's top bar and the section tabs.
    const TRIGGER = 160;

    const recompute = () => {
      let current = list[0] ?? "";
      for (const id of list) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= TRIGGER) current = id;
      }
      // The last section can be too short to reach the trigger line; pin the
      // marker to it once the page cannot scroll any further.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2 && list.length > 0) {
        current = list[list.length - 1];
      }
      setActive((prev) => (prev === current ? prev : current));
    };

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        recompute();
      });
    };

    recompute();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [key]);

  return active;
}

export default function SectionNav({ items, variant }: { items: SectionNavItem[]; variant: "rail" | "tabs" }) {
  const t = useTranslations("thesisDetail");
  const locale = useLocale();
  const active = useActiveSection(items.map((s) => s.id));
  const listRef = useRef<HTMLUListElement>(null);

  // Keep the active tab in view on a phone, where the row scrolls sideways.
  // The row is scrolled directly: scrollIntoView() would also scroll the
  // PAGE whenever the bar itself is off screen.
  useEffect(() => {
    if (variant !== "tabs") return;
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>(`[data-section="${active}"]`);
    if (!list || !tab) return;
    const row = list.getBoundingClientRect();
    const box = tab.getBoundingClientRect();
    if (box.left < row.left) list.scrollLeft -= row.left - box.left + 20;
    else if (box.right > row.right) list.scrollLeft += box.right - row.right + 20;
  }, [active, variant]);

  if (items.length < 2) return null;
  const count = (n: number) => localizeDigits(String(n), locale);

  if (variant === "rail") {
    return (
      <nav aria-label={t("onThisPage")} className="flex flex-col border-t border-divider pt-4 text-[14px] print:hidden">
        <p className="mb-2 text-[12px] font-semibold text-text-muted">{t("onThisPage")}</p>
        <ul className="flex flex-col">
          {items.map((item) => {
            const current = item.id === active;
            return (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  aria-current={current ? "location" : undefined}
                  className={`focus-field flex items-baseline justify-between gap-3 py-[7px] pl-3 leading-snug transition-colors hover:text-brand ${
                    current
                      ? "font-semibold text-brand shadow-[inset_2px_0_0_var(--ptec-brand)]"
                      : "text-text-body shadow-[inset_1px_0_0_var(--ptec-divider)]"
                  }`}
                >
                  <span className="min-w-0">{item.label}</span>
                  {item.count != null && (
                    <span className="shrink-0 font-normal tabular-nums text-text-muted">{count(item.count)}</span>
                  )}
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
      aria-label={t("onThisPage")}
      className="sticky top-[var(--ptec-sticky-top)] z-20 -mx-[var(--page-gutter)] mt-6 border-y border-divider bg-bg-body lg:hidden print:hidden"
    >
      <ul
        ref={listRef}
        className="flex gap-[22px] overflow-x-auto px-[var(--page-gutter)] text-[14px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item) => {
          const current = item.id === active;
          return (
            <li key={item.id} className="shrink-0">
              <a
                href={`#${item.id}`}
                data-section={item.id}
                aria-current={current ? "location" : undefined}
                className={`focus-field flex min-h-11 items-center whitespace-nowrap transition-colors ${
                  current ? "font-semibold text-brand shadow-[inset_0_-2px_0_var(--ptec-brand)]" : "text-text-body hover:text-text-heading"
                }`}
              >
                {item.short ?? item.label}
                {item.count != null && (
                  <span className={`ml-1.5 tabular-nums ${current ? "" : "text-text-muted"}`}>{count(item.count)}</span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
