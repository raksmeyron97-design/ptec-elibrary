"use client";

// components/ui/books/BookOnThisPage.tsx
//
// The book page's section navigation, in the two shapes the redesign draws:
//   - `rail`: the vertical "On this page" list in the sticky left column
//     (desktop), the active section marked by a 2px brand rule;
//   - `tabs`: the sticky horizontal bar under the hero on a phone.
//
// Replaces BookQuickNav, and keeps its gating props: a section the page does
// not render (no readable file, no copies, no database record) gets no link.
// Sections that STREAM in (reviews, related books) may still come back empty,
// so after mount a link whose target is not in the document is dropped rather
// than left pointing at nothing.

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

type Item = { id: string; label: string };

/** How far below the viewport's top a section must reach to count as the one
 *  being read: clears the phone's sticky bars and reads naturally on desktop. */
const ACTIVE_OFFSET_PX = 140;

export default function BookOnThisPage({
  variant,
  hasPdf,
  hasReviews,
  hasCopies = false,
}: {
  variant: "rail" | "tabs";
  hasPdf: boolean;
  hasReviews: boolean;
  hasCopies?: boolean;
}) {
  const t = useTranslations("bookDetail");
  const tCite = useTranslations("cite");

  const items: Item[] =
    variant === "rail"
      ? [
          { id: "details", label: t("overview") },
          { id: "about", label: t("aboutThisBook") },
          { id: "book-details", label: t("details") },
          ...(hasPdf ? [{ id: "reader", label: t("preview") }] : []),
          ...(hasCopies ? [{ id: "copies", label: t("physicalCopies") }] : []),
          ...(hasReviews ? [{ id: "reviews", label: t("reviews") }] : []),
          { id: "related", label: t("relatedBooks") },
        ]
      : [
          { id: "about", label: t("aboutTab") },
          { id: "book-details", label: t("details") },
          ...(hasReviews
            ? [
                { id: "reviews", label: t("reviews") },
                { id: "cite", label: tCite("cite") },
              ]
            : []),
        ];

  // null until mounted: the server cannot know which streamed sections will
  // arrive, so it renders every link and the client prunes.
  const [present, setPresent] = useState<Set<string> | null>(null);
  const [active, setActive] = useState<string>(items[0]?.id ?? "");
  const ids = items.map((item) => item.id).join(",");

  useEffect(() => {
    const wanted = ids.split(",");
    let frame = 0;
    const update = () => {
      frame = 0;
      const found = wanted.filter((id) => document.getElementById(id));
      setPresent((prev) =>
        prev && prev.size === found.length && found.every((id) => prev.has(id)) ? prev : new Set(found),
      );
      // The active section is the last one whose top has scrolled past the
      // offset. At the very bottom the last section wins even if it is short.
      let current = found[0] ?? "";
      for (const id of found) {
        const top = document.getElementById(id)!.getBoundingClientRect().top;
        if (top - ACTIVE_OFFSET_PX <= 0) current = id;
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (atBottom && found.length > 0) current = found[found.length - 1];
      setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    // Streamed sections land after hydration; re-check when the DOM grows.
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      observer.disconnect();
    };
  }, [ids]);

  const shown = present ? items.filter((item) => present.has(item.id)) : items;

  if (variant === "rail") {
    return (
      <nav aria-label={t("onThisPage")} className="flex flex-col border-t border-divider pt-4 text-[14px]">
        <p className="mb-2 text-[12px] font-semibold text-text-muted">{t("onThisPage")}</p>
        <ul className="flex flex-col">
          {shown.map((item) => {
            const isActive = item.id === active;
            return (
              <li key={item.id}>
                <a
                  href={`#${item.id}`}
                  aria-current={isActive ? "location" : undefined}
                  className={`block py-[7px] pl-3 leading-snug transition-colors hover:text-brand ${
                    isActive
                      ? "font-semibold text-brand shadow-[inset_2px_0_0_var(--ptec-brand)]"
                      : "text-text-body shadow-[inset_1px_0_0_var(--ptec-divider)]"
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
      aria-label={t("onThisPage")}
      className="sticky top-[var(--ptec-sticky-top)] z-20 -mx-[var(--page-gutter)] mt-6 border-y border-divider bg-bg-body lg:hidden"
    >
      <ul className="flex overflow-x-auto px-[var(--page-gutter)] text-[14px] font-medium [scrollbar-width:none]">
        {shown.map((item) => {
          const isActive = item.id === active;
          return (
            <li key={item.id} className="flex-1 shrink-0">
              <a
                href={`#${item.id}`}
                aria-current={isActive ? "location" : undefined}
                className={`flex min-h-12 items-center justify-center whitespace-nowrap px-3 transition-colors ${
                  isActive
                    ? "text-brand shadow-[inset_0_-2px_0_var(--ptec-brand)]"
                    : "text-text-muted hover:text-text-heading"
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
