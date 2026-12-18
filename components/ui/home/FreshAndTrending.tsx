// components/ui/home/FreshAndTrending.tsx
//
// Section 6 of the homepage, two columns side by side:
//
//   New this week     the newest books, theses and journal articles
//                     (getRecentAdditions), each with what it is and when it
//                     arrived
//   Most read         the theses readers open most (getTrendingThesesCached),
//                     ranked 01–05 in gold
//
// Each column is its own <section> with its own heading. One that has
// nothing to say steps aside and the other takes the width; with neither,
// the section renders nothing.

import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AboutArrowLink } from "@/components/about/actions";
import { GOLD } from "@/components/about/primitives";
import { getRecentAdditions, getTrendingThesesCached, type RecentItem, type RecentItemType } from "@/lib/home-data";
import { ARTICLES_BASE_PATH } from "@/lib/journals/urls";
import { isKhmer, ordinal } from "@/lib/home/layout";
import { ROW, ROW_LINK } from "./explore-kit";
import { SectionHead, keyWord } from "./kit";

const FRESH_ROWS = 5;
/** Fewer than this many ranked theses is not yet a ranking. */
const TRENDING_MIN = 3;

const TYPE: Record<RecentItemType, { hrefBase: string; labelKey: "badgeBook" | "badgeThesis" | "badgePublication" }> = {
  book: { hrefBase: "/books", labelKey: "badgeBook" },
  thesis: { hrefBase: "/theses", labelKey: "badgeThesis" },
  publication: { hrefBase: ARTICLES_BASE_PATH, labelKey: "badgePublication" },
};

/** Cambodia time, so "added" dates agree with the rest of the site's clock. */
const DATES = {
  en: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Phnom_Penh" }),
  km: new Intl.DateTimeFormat("km-KH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Phnom_Penh" }),
};

function TitleText({ title }: { title: string }) {
  const km = isKhmer(title);
  return (
    <span
      lang={km ? "km" : undefined}
      className={`block line-clamp-2 text-[16px] font-semibold ${km ? "font-kh leading-[1.6]" : "leading-[1.4]"}`}
    >
      {title}
    </span>
  );
}

export default async function FreshAndTrending() {
  const [{ items }, theses, t, tPage, tSearch, locale] = await Promise.all([
    getRecentAdditions(FRESH_ROWS),
    getTrendingThesesCached(),
    getTranslations("home"),
    getTranslations("homePage"),
    getTranslations("search"),
    getLocale(),
  ]);
  const fresh: RecentItem[] = items.slice(0, FRESH_ROWS);
  const trending = theses.length >= TRENDING_MIN ? theses : [];
  if (fresh.length === 0 && trending.length === 0) return null;

  const dates = locale === "km" ? DATES.km : DATES.en;
  const both = fresh.length > 0 && trending.length > 0;

  return (
    <div className="border-b border-divider">
      <div className={`page-container grid gap-16 py-16 lg:py-24 ${both ? "lg:grid-cols-2 lg:gap-20" : ""}`}>
        {fresh.length > 0 && (
          <section aria-labelledby="fresh-title" className="min-w-0 scroll-mt-24">
            <SectionHead
              headingId="fresh-title"
              eyebrow={tPage("freshEyebrow")}
              title={tPage.rich("freshTitleRich", { k: keyWord })}
              action={<AboutArrowLink href="/books?sort=newest">{tPage("freshAll")}</AboutArrowLink>}
            />
            <ul className="hm-stagger">
              {fresh.map((item) => {
                const type = TYPE[item.type];
                return (
                  <li key={`${item.type}-${item.id}`} className={ROW}>
                    <Link href={`${type.hrefBase}/${item.slug}`} prefetch={false} className={`${ROW_LINK} min-w-0`}>
                      <TitleText title={item.title} />
                      <span className="mt-0.5 block text-[14px] text-text-muted">{tSearch(type.labelKey)}</span>
                    </Link>
                    <time
                      dateTime={item.addedAt}
                      lang={locale === "km" ? "km" : undefined}
                      className={`${GOLD} shrink-0 text-[14px] font-semibold tabular-nums`}
                    >
                      {dates.format(new Date(item.addedAt))}
                    </time>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {trending.length > 0 && (
          <section aria-labelledby="trending-title" className="min-w-0 scroll-mt-24">
            <SectionHead
              headingId="trending-title"
              eyebrow={t("trendingResearchEyebrow")}
              title={tPage.rich("trendingTitleRich", { k: keyWord })}
              action={<AboutArrowLink href="/theses">{tPage("trendingAll")}</AboutArrowLink>}
            />
            <ol className="hm-stagger">
              {trending.map((thesis, i) => (
                <li key={thesis.id} className={`${ROW} justify-start`}>
                  <span
                    aria-hidden
                    className={`${GOLD} w-9 shrink-0 self-start pt-0.5 font-record text-[22px] font-semibold leading-none tabular-nums`}
                  >
                    {ordinal(i + 1, locale)}
                  </span>
                  <Link href={`/theses/${thesis.slug ?? thesis.id}`} prefetch={false} className={`${ROW_LINK} min-w-0`}>
                    <TitleText title={thesis.title} />
                    <span className="mt-0.5 block text-[14px] text-text-muted">
                      {tSearch("badgeThesis")} ·{" "}
                      {tPage("trendingMeta", { views: thesis.view_count ?? 0, downloads: thesis.download_count ?? 0 })}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </div>
  );
}
