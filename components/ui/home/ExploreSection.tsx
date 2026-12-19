// components/ui/home/ExploreSection.tsx
//
// Section 5 of the homepage: "Find your way through the collection" — three
// columns of hairline rows: By collection, By subject, Learning paths.
//
// The first column is this file's. The other two are <SubjectHubLinks>, which
// the PAGE passes in as children, so the homepage itself renders the subject
// hubs (lib/home/subject-hub-links.test.ts holds it to that, and to reading
// the sitemap's own subject predicate).
//
// "By collection" is also the homepage's statistics list, and the contract
// e2e/resource-stats.spec.ts reads is kept exactly: one <dl> inside
// section[aria-labelledby="home-library-statistics"], one <dt> per <dd>,
// each <dd> a bare number, `data-stat` naming the metric, and the total equal
// to the three categories beside it (all from getCollectionStats(), the one
// source of counts). Learning paths and the printed collection are counted
// too, but they are not digital resources, so they sit OUTSIDE the list —
// a reader adding up the list must arrive at its total.

import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getCollectionStats, formatCount } from "@/lib/collection-stats";
import {
  DIGITAL_LIBRARY_ITEMS,
  type DigitalLibraryDescriptionKey,
} from "@/components/layout/digital-library-nav";
import { JOURNALS_PATH } from "@/lib/journals/urls";
import { ExploreColumn, GoldCount, ROW, ROW_LINK, RowArrow, RowLabel } from "./explore-kit";
import { HomeSection, SectionHead, keyWord } from "./kit";

export default async function ExploreSection({ children }: { children?: ReactNode }) {
  const [t, tPage, tNav, locale, stats] = await Promise.all([
    getTranslations("home"),
    getTranslations("homePage"),
    getTranslations("nav"),
    getLocale(),
    getCollectionStats(),
  ]);

  const describe = (key: DigitalLibraryDescriptionKey) => tNav(key);
  // The digital collections that sum to the total, each with its own words.
  const figures =
    stats === null
      ? null
      : (
          [
            { key: "total", value: stats.totalDigitalResources, label: t("statDigitalResources"), href: "/books", description: null },
            { key: "books", value: stats.books, label: t("statEbooks"), href: "/books", description: describe("digitalLibraryBooksDescription") },
            { key: "theses", value: stats.theses, label: t("statTheses"), href: "/theses", description: describe("digitalLibraryThesesDescription") },
            { key: "publications", value: stats.publications, label: t("statPublications"), href: JOURNALS_PATH, description: describe("digitalLibraryJournalsDescription") },
          ] as const
        ).filter((f) => f.key === "total" || f.value > 0);

  // Every external collection, not only the first (lib/journals/urls.test.ts).
  const external = DIGITAL_LIBRARY_ITEMS.filter((item) => item.external);

  return (
    <HomeSection headingId="explore-title">
      <SectionHead
        headingId="explore-title"
        eyebrow={tPage("exploreEyebrow")}
        title={tPage.rich("exploreTitleRich", { k: keyWord })}
      />

      <div className="hm-stagger grid gap-12 lg:grid-cols-3 lg:gap-10">
        <section aria-labelledby="home-library-statistics" className="min-w-0">
          <ExploreColumn headingId="home-library-statistics" title={tPage("exploreByCollection")}>
            {figures !== null && (
              <dl>
                {figures.map(({ key, value, label, href, description }) => (
                  // data-stat names the metric so tests (and anyone reading
                  // the DOM) can tell the figures apart without the label.
                  <div key={key} data-stat={key} className={ROW}>
                    <dt className="min-w-0">
                      <Link href={href} className={ROW_LINK}>
                        <RowLabel label={label} description={description} />
                      </Link>
                    </dt>
                    <dd>
                      <GoldCount large={key === "total"}>{formatCount(value, locale)}</GoldCount>
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            <ul>
              {stats !== null && stats.learningPaths > 0 && (
                <li className={ROW}>
                  <Link href="/paths" className={ROW_LINK}>
                    <RowLabel label={tNav("learningPaths")} description={describe("digitalLibraryPathsDescription")} />
                  </Link>
                  <GoldCount>{formatCount(stats.learningPaths, locale)}</GoldCount>
                </li>
              )}
              <li className={ROW}>
                <Link href="/catalogs" className={ROW_LINK}>
                  <RowLabel label={tNav("booksInLibrary")} description={tNav("physicalLibraryDescription")} />
                </Link>
                {stats !== null && stats.physicalCatalogs > 0 ? (
                  <GoldCount>{formatCount(stats.physicalCatalogs, locale)}</GoldCount>
                ) : (
                  <RowArrow />
                )}
              </li>
              {external.map((item) => (
                <li key={item.labelKey} className={ROW}>
                  <a href={item.href} target="_blank" rel="noopener noreferrer" className={ROW_LINK}>
                    <RowLabel label={tNav(item.labelKey)} description={describe(item.descriptionKey)} />
                    <span className="sr-only"> ({tPage("exploreExternal")})</span>
                  </a>
                  <RowArrow external />
                </li>
              ))}
            </ul>
          </ExploreColumn>
        </section>

        {children}
      </div>
    </HomeSection>
  );
}
