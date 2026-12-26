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
// The links are plain in-page links. With `motion` (the journal pages) the jump
// is smooth and one marker glides; without it both are immediate.

import { useEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { TEXT_TAB_CURRENT, TEXT_TAB_MARKER } from "@/components/ui/record/styles";
import { useLocale, useTranslations } from "next-intl";
import { localizeDigits } from "@/components/ui/theses/record/display";
import { motionAllowed } from "@/lib/motion/motion";
import { MARKER, useGlidingMarker } from "@/lib/motion/use-gliding-marker";

export type SectionNavItem = {
  id: string;
  label: string;
  /** A shorter label for the phone's tabs ("Cite" for "Cite this article"). */
  short?: string;
  count?: number;
};

/** How long the page must stand still after a jump before scrolling counts again. */
const JUMP_SETTLED = 200;

function smoothPage(on: boolean) {
  document.documentElement.style.scrollBehavior = on ? "smooth" : "";
}

function release(hold: RefObject<boolean>) {
  hold.current = false;
  smoothPage(false);
}

/**
 * `hold` is set by a click on a link when the marker glides: it goes straight
 * to the section that was chosen instead of stopping at each one the page
 * scrolls past, and follows the reader again once the page has come to rest.
 */
function useActiveSection(ids: string[], hold: RefObject<boolean>): [string, (id: string) => void] {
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
    let settle: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      if (hold.current) {
        clearTimeout(settle);
        settle = setTimeout(() => release(hold), JUMP_SETTLED);
        return;
      }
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
      clearTimeout(settle);
      release(hold);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [key, hold]);

  return [active, setActive];
}

export default function SectionNav({
  items,
  variant,
  motion = false,
}: {
  items: SectionNavItem[];
  variant: "rail" | "tabs";
  /** The journal pages' motion: one marker glides to the current section. */
  motion?: boolean;
}) {
  const t = useTranslations("thesisDetail");
  const locale = useLocale();
  const hold = useRef(false);
  const [active, setActive] = useActiveSection(items.map((s) => s.id), hold);
  const listRef = useRef<HTMLUListElement>(null);
  useGlidingMarker(listRef, active, motion);

  const jump = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (!motion || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const from = window.scrollY;
    hold.current = true;
    setActive(id);
    // The link itself still does the jump, so the address and the keyboard's
    // place move as they always did; this only makes the way there visible.
    if (motionAllowed()) smoothPage(true);
    // Already there: no scrolling follows to end the hold.
    setTimeout(() => {
      if (window.scrollY === from) release(hold);
    }, JUMP_SETTLED);
  };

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
        <ul ref={listRef} className="flex flex-col">
          {items.map((item) => {
            const current = item.id === active;
            return (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  data-item={item.id}
                  onClick={(event) => jump(event, item.id)}
                  aria-current={current ? "location" : undefined}
                  className={`focus-field flex items-baseline justify-between gap-3 py-[7px] pl-3 leading-snug transition-colors hover:text-brand ${motion ? "relative" : ""} ${
                    !current
                      ? "text-text-body shadow-[inset_1px_0_0_var(--ptec-divider)]"
                      : motion
                        ? "font-semibold text-brand shadow-[inset_1px_0_0_var(--ptec-divider)]"
                        : "font-semibold text-brand shadow-[inset_2px_0_0_var(--ptec-brand)]"
                  }`}
                >
                  {motion && current && <span {...MARKER} className="pointer-events-none absolute inset-y-0 left-0 w-0.5 bg-brand" />}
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
      className="under-topbar sticky top-[var(--ptec-sticky-top)] z-20 -mx-[var(--page-gutter)] mt-6 border-y border-divider bg-bg-body lg:hidden print:hidden"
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
                data-item={item.id}
                onClick={(event) => jump(event, item.id)}
                aria-current={current ? "location" : undefined}
                className={`focus-field flex min-h-11 items-center whitespace-nowrap transition-colors ${motion ? "relative" : ""} ${
                  !current
                    ? "text-text-body hover:text-text-heading"
                    : motion
                      ? TEXT_TAB_CURRENT
                      : "font-semibold text-brand shadow-[inset_0_-2px_0_var(--ptec-brand)]"
                }`}
              >
                {motion && current && <span {...MARKER} className={TEXT_TAB_MARKER} />}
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
