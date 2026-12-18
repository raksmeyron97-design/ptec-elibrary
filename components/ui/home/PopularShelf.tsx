// components/ui/home/PopularShelf.tsx
//
// Section 3 of the homepage: "Read by PTEC students" — six covers per tab,
// four ways of ranking the shelf.
//
//   Popular          getMostViewedBooksCached()  — by views
//   New this week    getRecentlyAddedCached(), only what arrived in the last
//                    seven days; the tab is left out when nothing did
//   Recently added   getRecentlyAddedCached()    — newest first
//   Most downloaded  the trending set the page already fetched
//
// Everything here is public data, so it prerenders. Signed-in readers with
// books in progress see "Continue reading" instead: <ContinueReadingSwap>
// replaces this section after hydration, without a cookie read on the
// server. Signed-out readers get one line inviting them to sign in
// (<SignedOutOnly>, also decided in the browser).

import type { ReactNode } from "react";
import NextLink from "next/link";
import { getTranslations } from "next-intl/server";
import { GOLD } from "@/components/about/primitives";
import { AboutArrowLink } from "@/components/about/actions";
import { getMostViewedBooksCached, getRecentlyAddedCached } from "@/lib/home-data";
import { toBookCardList, type BookCardData } from "@/lib/books/card-data";
import { arrivedWithin } from "@/lib/home/shelves";
import HomeBookTile, { SHELF_ITEM, SHELF_ROW } from "./HomeBookTile";
import PopularTabs, { type PopularTab } from "./PopularTabs";
import SignedOutOnly from "./SignedOutOnly";
import { HomeSection, SectionHead, keyWord } from "./kit";

const SHELF = 6;

const goldNumber = (chunks: ReactNode) => (
  <span className={`${GOLD} font-semibold tabular-nums`}>{chunks}</span>
);

export default async function PopularShelf({ trending }: { trending: BookCardData[] }) {
  const [t, tPage, viewed, recent] = await Promise.all([
    getTranslations("home"),
    getTranslations("homePage"),
    getMostViewedBooksCached(),
    getRecentlyAddedCached(),
  ]);

  const recentCards = toBookCardList(recent);
  // The page is regenerated at most once a minute, so "this week" is
  // measured from that render.
  const thisWeek = arrivedWithin(recentCards);
  const popular = viewed.length > 0 ? toBookCardList(viewed) : trending;

  const shelves: { id: string; label: string; books: BookCardData[] }[] = [
    { id: "popular", label: tPage("tabPopular"), books: popular },
    { id: "week", label: tPage("tabNewWeek"), books: thisWeek },
    { id: "recent", label: tPage("tabRecent"), books: recentCards },
    { id: "downloads", label: tPage("tabDownloads"), books: trending },
  ].filter((shelf) => shelf.id !== "week" || shelf.books.length > 0);

  // Nothing at all to show (the reads failed): the section steps aside
  // rather than drawing four empty tabs.
  if (shelves.every((shelf) => shelf.books.length === 0)) return null;

  const tabs: PopularTab[] = shelves.map((shelf) => ({
    id: shelf.id,
    label: shelf.label,
    panel:
      shelf.books.length === 0 ? (
        <p className="py-10 text-center text-[15px] text-text-muted">{tPage("tabEmpty")}</p>
      ) : (
        <ul className={SHELF_ROW}>
          {shelf.books.slice(0, SHELF).map((book) => (
            <li key={book.slug} className={SHELF_ITEM}>
              <HomeBookTile
                book={book}
                meta={
                  (book.viewCount ?? 0) > 0 &&
                  tPage.rich("viewsCount", { count: book.viewCount ?? 0, n: goldNumber })
                }
              />
            </li>
          ))}
        </ul>
      ),
  }));

  return (
    <HomeSection headingId="popular-title">
      <SectionHead
        headingId="popular-title"
        eyebrow={t("popularEyebrow")}
        title={tPage.rich("popularTitleRich", { k: keyWord })}
        action={<AboutArrowLink href="/books">{tPage("popularBrowseAll")}</AboutArrowLink>}
      />
      <PopularTabs label={tPage("popularTabsLabel")} tabs={tabs} />

      {/* Anonymous readers only — hidden after hydration rather than decided
          on the server, so the page stays prerenderable. Auth routes are not
          locale-prefixed, hence plain next/link. */}
      <SignedOutOnly>
        <p className="about-copy about-wrap mt-8 text-[15px] text-text-muted">
          {tPage("signedOutLine")}{" "}
          <NextLink href="/auth/login" className="font-semibold text-brand underline-offset-4 hover:underline">
            {t("popularSignIn")}
          </NextLink>
        </p>
      </SignedOutOnly>
    </HomeSection>
  );
}
