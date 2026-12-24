import type { CSSProperties } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { CollectionCounts } from "@/lib/admin/collection-pulse";
import { numberFormat } from "./formatters";

type ShelfKey = keyof CollectionCounts;

/** Shelf order: the digital collection, the print collection, then the guided
 *  routes through both. */
const SHELVES: ShelfKey[] = ["books", "theses", "publications", "printTitles", "printCopies", "learningPaths"];

/**
 * "What the library holds": one figure per shelf, between the band and the
 * tabs. These are stock, not traffic, so they never follow the date range. The
 * counts come from the public counting rule (`getCollectionStats`), so a figure
 * can never disagree with the homepage.
 *
 * A shelf links to its admin list only when the viewer can open that list
 * (`hrefs`, decided by the caller from the route registry). A count that could
 * not be read says "Unavailable", never 0.
 */
export default function CollectionStrip({
  counts,
  hrefs,
}: {
  counts: CollectionCounts | null;
  hrefs: Partial<Record<ShelfKey, string>>;
}) {
  const t = useTranslations("adminDashboard.library.collection");
  const nf = numberFormat(useLocale());

  if (counts === null) return <p className="dash-none">{t("unavailable")}</p>;

  return (
    <ul className="dash-holdings" aria-label={t("title")} title={t("hint")}>
      {SHELVES.map((key, i) => {
        const value = counts[key];
        const href = hrefs[key];
        const body = (
          <>
            {value === null ? <b data-none="">{t("countUnavailable")}</b> : <b>{nf.format(value)}</b>}
            <span>{t(key)}</span>
          </>
        );
        return (
          <li key={key} style={{ "--i": i } as CSSProperties}>
            {href ? (
              <Link href={href} className="dash-holding">
                {body}
              </Link>
            ) : (
              <div className="dash-holding">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
