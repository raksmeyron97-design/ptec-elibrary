import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { numberFormat, relativeFromNow } from "@/components/admin/dashboard/formatters";
import { Nothing, SectionHead } from "@/components/admin/insights/parts";
import type { SearchAnalyticsTerm } from "@/app/actions/search-insights";
import FixButton from "./FixButton";

/**
 * Ranked search terms. The hairline under a term is a bar scaled against the
 * top one, so one dominant query and a flat long tail look different. One
 * colour for every bar: the length already says the number.
 */
export default async function PopularSearches({
  items,
  totalSearches,
  viewAllHref,
  termHref,
  now,
  variant = "top",
}: {
  items: SearchAnalyticsTerm[];
  totalSearches: number;
  viewAllHref: string;
  /** Where a term leads: its own rows in the log or in the failed list. */
  termHref: (term: string) => string;
  now: number;
  /** "top" = successful searches, "zero" = searches that found nothing. */
  variant?: "top" | "zero";
}) {
  const [t, locale] = await Promise.all([getTranslations("adminSearchInsights.popular"), getLocale()]);
  const nf = numberFormat(locale);
  const scale = Math.max(1, ...items.map((item) => item.count));
  const color = variant === "zero" ? "var(--ptec-danger)" : undefined;

  return (
    <section aria-labelledby={`popular-${variant}`}>
      <SectionHead id={`popular-${variant}`} title={t(`${variant}Title`)} note={t(`${variant}Subtitle`)}>
        {items.length > 0 && (
          <Link href={viewAllHref} className="adm-link" scroll={false}>
            {t("viewAll")}
          </Link>
        )}
      </SectionHead>
      {items.length === 0 ? (
        <Nothing title={t(variant === "zero" ? "zeroNone" : "emptyTitle")}>
          {variant === "zero" ? null : t("emptyBody")}
        </Nothing>
      ) : (
        <ol className="ains-rank">
          {items.map((item) => {
            const seen = item.lastSearchedAt ? relativeFromNow(locale, item.lastSearchedAt, now) : "";
            return (
              <li key={item.term}>
                <Link href={termHref(item.term)} scroll={false} className="ains-rank-name" dir="auto">
                  {item.term}
                </Link>
                {variant === "zero" ? (
                  <small>{seen}</small>
                ) : (
                  <small title={seen ? t("lastSearched", { when: seen }) : undefined}>
                    {t("share", { pct: nf.format(totalSearches > 0 ? Math.round((item.count / totalSearches) * 1000) / 10 : 0) })}
                  </small>
                )}
                <b>{nf.format(item.count)}</b>
                {variant === "zero" && <FixButton term={item.term} count={item.count} />}
                <i style={{ width: `${Math.max(1, (item.count / scale) * 100)}%`, background: color }} aria-hidden="true" />
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
