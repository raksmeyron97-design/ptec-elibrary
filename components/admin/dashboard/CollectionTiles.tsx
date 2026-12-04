import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import type { CollectionCounts } from "@/lib/admin/collection-pulse";
import { numberFormat } from "./formatters";

type TileKey = keyof CollectionCounts;

/** Shelf order: the digital collection, the print collection, then the guided
 *  routes through both. */
const TILES: TileKey[] = ["books", "theses", "publications", "printTitles", "printCopies", "learningPaths"];

/**
 * "What the library holds" — one strip, one cell per shelf.
 *
 * These are STOCK, not traffic: they never follow the date range, and the
 * section says so, because a row of big numbers directly above a row of
 * period numbers is otherwise read as one set. They are drawn QUIETER than
 * the period's KPI cards (one white strip, 20px figures, no icon tiles) for
 * the same reason: they change slowly, and the six solid navy/black/gold
 * blocks they used to be were the loudest thing on a page whose news is the
 * period below them. The counts come from the public counting rule
 * (`getCollectionStats`) so a cell can never disagree with the homepage.
 *
 * A cell links to its admin list only when the viewer can open that list —
 * `hrefs` is decided by the caller from the route registry, so no cell points
 * at a 403. A count that could not be read says "Unavailable", never 0.
 */
export default function CollectionTiles({
  counts,
  hrefs,
}: {
  counts: CollectionCounts | null;
  hrefs: Partial<Record<TileKey, string>>;
}) {
  const t = useTranslations("adminDashboard.library.collection");
  const nf = numberFormat(useLocale());

  return (
    <section aria-labelledby="collection-heading">
      <div className="dash-section-head">
        <h2 id="collection-heading">{t("title")}</h2>
        <p>{t("hint")}</p>
      </div>

      {counts === null ? (
        <p className="dash-card mt-3 px-4 py-5 text-sm text-text-muted">{t("unavailable")}</p>
      ) : (
        /* Sized by the COLUMN, not the window: the admin sidebar can be a
           64px rail or 256px wide, so a viewport breakpoint cannot know how
           much room six cells have. */
        <div className="@container mt-3">
          <ul className="dash-stats grid grid-cols-2 @lg:grid-cols-3 @5xl:grid-cols-6">
            {TILES.map((key) => {
              const value = counts[key];
              const href = hrefs[key];
              const body = (
                <>
                  <span className="dash-stat-label dash-truncate">{t(key)}</span>
                  <span className="flex items-center justify-between gap-2">
                    <span className="dash-stat-value">
                      {value === null ? (
                        <span className="text-[13px] font-semibold text-[var(--dash-ink-3)]">{t("countUnavailable")}</span>
                      ) : (
                        nf.format(value)
                      )}
                    </span>
                    {href && <ChevronRight className="dash-stat-go h-4 w-4" aria-hidden="true" />}
                  </span>
                </>
              );
              return (
                <li key={key} className="min-w-0">
                  {href ? (
                    <Link href={href} className="dash-stat">
                      {body}
                    </Link>
                  ) : (
                    <div className="dash-stat">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
