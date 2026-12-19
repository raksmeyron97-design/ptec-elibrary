"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { toBookCardList, type BookCardData } from "@/lib/books/card-data";
import { useSession } from "@/components/providers/SessionProvider";
import { AboutArrowLink } from "@/components/about/actions";
import HomeBookTile, { SHELF_ITEM, SHELF_ROW } from "./HomeBookTile";
import { HomeSection, SectionHead } from "./kit";

// The card already carries lastReadAt, so this is just the card's type.
type ContinueBook = BookCardData;

/**
 * Swaps the public "Popular with PTEC students" shelf for a personalised
 * "Continue reading" shelf, for the signed-in minority who have one.
 *
 * `children` is the public shelf, rendered on the server and baked into the
 * prerendered HTML — so anonymous visitors (and crawlers) get the real content
 * with no JavaScript and no request to this component's API. Deciding this
 * server-side is what used to make /home dynamic for everyone.
 *
 * It takes the SAME shell, header and tile as the shelf it replaces, so the
 * swap changes the books and the title — not the section's size or rhythm.
 */
export default function ContinueReadingSwap({ children }: { children: ReactNode }) {
  const t = useTranslations("home");
  const { user, loading } = useSession();
  const [books, setBooks] = useState<ContinueBook[] | null>(null);

  useEffect(() => {
    // Signed out: nothing to fetch — `shown` below is null without a user.
    if (loading || !user) return;
    let active = true;
    fetch("/api/me/continue-reading", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : { books: [] }))
      .then((data: { books?: unknown[] }) => {
        // `res.json()` is `any`, so an annotation here would ASSERT the card
        // type rather than produce it — the one hole a phantom brand cannot
        // close. Narrowing the rows for real is both the honest type and the
        // second half of the payload fix: /api/me/continue-reading already
        // sends only these fields, and this guarantees it whatever it sends.
        if (active) setBooks(toBookCardList((data.books ?? []) as never[]));
      })
      .catch(() => {
        // A failed personalisation fetch must never blank the shelf — fall
        // through to the public one.
        if (active) setBooks([]);
      });
    return () => {
      active = false;
    };
  }, [user, loading]);

  // Derived, not stored: books fetched for an account that has since signed
  // out are never shown, with no state write to wait for.
  const shown = user ? books : null;
  if (!shown || shown.length === 0) return <>{children}</>;

  return (
    <HomeSection headingId="foryou-title">
      <SectionHead
        headingId="foryou-title"
        eyebrow={t("forYou")}
        title={t("continueReading")}
        action={<AboutArrowLink href="/dashboard#in-progress">{t("myShelf")}</AboutArrowLink>}
      />
      <ul className={SHELF_ROW}>
        {shown.slice(0, 6).map((book) => (
          <li key={book.slug} className={SHELF_ITEM}>
            <HomeBookTile
              book={book}
              progress={book.progressPct ?? 0}
              meta={
                <span className="font-semibold text-accent-text tabular-nums dark:text-accent">
                  {t("readPct", { pct: book.progressPct ?? 0 })}
                </span>
              }
            />
          </li>
        ))}
      </ul>
    </HomeSection>
  );
}
