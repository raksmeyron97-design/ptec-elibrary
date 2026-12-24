import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import type { CollectionHealthData } from "@/lib/admin/intelligence";
import { EBOOKS_BASE_PATH } from "@/lib/admin/ebooks-url";
import DashPanel from "./DashPanel";
import { numberFormat } from "./formatters";

/**
 * What the library holds and what is missing from it. These numbers do not
 * follow the date range, and every gap leads to the place that fixes it.
 */
export default async function CollectionHealthCards({ health }: { health: CollectionHealthData }) {
  const [t, tContent, locale] = await Promise.all([
    getTranslations("adminDashboard.health"),
    getTranslations("adminDashboard.content"),
    getLocale(),
  ]);
  const nf = numberFormat(locale);

  const totals = [
    { key: "books", value: health.totals.books, href: EBOOKS_BASE_PATH },
    { key: "theses", value: health.totals.theses, href: "/admin/theses" },
    { key: "publications", value: health.totals.publications, href: "/admin/publications" },
    { key: "posts", value: health.totals.posts, href: "/admin/posts" },
  ];

  const gaps = [
    { key: "brokenFiles", value: health.brokenFiles, href: "/admin/data-quality" },
    { key: "drafts", value: health.drafts, href: "/admin/review" },
    { key: "oldDrafts", value: health.oldDrafts, href: "/admin/review" },
    { key: "missingCover", value: health.missingCover, href: "/admin/data-quality" },
    { key: "missingDescription", value: health.missingDescription, href: "/admin/data-quality" },
    { key: "missingAuthor", value: health.missingAuthor, href: "/admin/data-quality" },
    { key: "missingDepartment", value: health.missingDepartment, href: "/admin/data-quality" },
    { key: "missingLanguage", value: health.missingLanguage, href: "/admin/data-quality" },
    { key: "missingIdentifier", value: health.missingIdentifier, href: "/admin/data-quality" },
    { key: "missingKeywords", value: health.missingKeywords, href: "/admin/data-quality" },
    { key: "neverViewed", value: health.neverViewed, href: "/admin?view=content&preset=neverViewed" },
  ];

  return (
    <DashPanel id="health" title={tContent("healthTitle")} note={t("lifetimeNote")}>
      <ul className="dash-figures mt-3">
        {totals.map(({ key, value, href }) => (
          <li key={key}>
            <Link href={href} className="dash-figure dash-figure--link">
              <span className="dash-figure-num">{nf.format(value)}</span>
              <span className="dash-figure-name">{t(`totals.${key}`)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-4">
        <Link href="/admin/catalogs" className="dash-link">
          {health.totals.catalog === 0
            ? t("catalogEmptyTitle")
            : t("catalogCount", { count: nf.format(health.totals.catalog) })}
        </Link>
        {health.totals.catalog === 0 && <span className="dash-small ms-3">{t("catalogEmptyHint")}</span>}
      </p>

      {/* A closed gap goes quiet; broken files are the only red one. */}
      <ul className="dash-gaps">
        {gaps.map(({ key, value, href }) => (
          <li key={key}>
            <Link
              href={href}
              className={`dash-gap ${
                value === 0 ? "dash-status--neutral" : key === "brokenFiles" ? "dash-status--crit" : "dash-status--warn"
              }`}
            >
              <span>{t(`gaps.${key}`)}</span>
              <b className="dash-count" data-long="">
                {nf.format(value)}
              </b>
            </Link>
          </li>
        ))}
      </ul>
    </DashPanel>
  );
}
