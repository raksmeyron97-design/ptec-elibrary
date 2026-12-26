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
          { id: "about", label: t("aboutThisBook") },
          ...(hasPdf ? [{ id: "reader", label: t("preview") }] : []),
          { id: "book-details", label: t("details") },
          ...(hasCopies ? [{ id: "copies", label: t("inTheLibrary") }] : []),
          ...(hasReviews
            ? [
                { id: "reviews", label: t("reviews") },
                { id: "cite", label: t("citeAndNotes") },
              ]
            : []),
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
      <nav aria-label={t("onThisPage")} className="bkp-nav">
        <p>{t("onThisPage")}</p>
        <ul>
          {shown.map((item) => (
            <li key={item.id}>
              <a href={`#${item.id}`} aria-current={item.id === active ? "location" : undefined}>
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    );
  }

  return (
    <nav
      aria-label={t("onThisPage")}
      className="under-topbar sticky top-[var(--ptec-sticky-top)] z-20 -mx-[var(--page-gutter)] bkp-tabs border-b border-border-strong bg-bg-body lg:hidden"
    >
      <ul className="flex overflow-x-auto px-[var(--page-gutter)] text-[15px] [scrollbar-width:none]">
        {shown.map((item) => {
          const isActive = item.id === active;
          return (
            <li key={item.id} className="flex-1 shrink-0">
              <a
                href={`#${item.id}`}
                aria-current={isActive ? "location" : undefined}
                className={`flex min-h-12 items-center justify-center whitespace-nowrap px-3 transition-colors ${
                  isActive
                    ? "font-semibold text-brand shadow-[inset_0_-3px_0_var(--ptec-accent-line)]"
                    : "text-text-body hover:text-brand"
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
