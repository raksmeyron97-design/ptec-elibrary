import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { getPublicBookMetrics, getPublicMetricsBook } from "@/lib/metrics/public-book";
import { PUBLIC_MIN_VIEWS } from "@/lib/metrics/public";
import { buildBuckets } from "@/lib/metrics/series";

/** Views over time as one small line, with the way to the Metrics page. Only
 *  drawn once the book has enough views for the line to say something. */
export default async function ReadingTeaser({ slug }: { slug: string }) {
  const locale = await getLocale();
  // The line is an extra: a failed read must not take the book page with it.
  const metrics = await getPublicMetricsBook(slug)
    .then((book) => book && getPublicBookMetrics(book.id, book.addedAt, locale))
    .catch(() => null);
  if (!metrics || metrics.totals.views < PUBLIC_MIN_VIEWS) return null;

  const t = await getTranslations("bookDetail");
  const { totals, days, since, today } = metrics;
  const sums = buildBuckets(days, { from: since, to: today }, today).map((bucket) => bucket.views);
  const top = Math.max(1, ...sums);
  const line = sums.map((n, i) => `${((i / Math.max(1, sums.length - 1)) * 300).toFixed(1)},${(60 - (n / top) * 56).toFixed(1)}`).join(" ");

  return (
    <section aria-labelledby="book-reading" className="bkp-section bkp-teaser">
      <div>
        <h2 id="book-reading">{t("teaser.title")}</h2>
        <p>{t("teaser.line", { views: totals.views, opens: totals.opens, downloads: totals.downloads })}</p>
      </div>
      {sums.length > 1 && (
        <svg viewBox="0 0 300 64" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={line} />
        </svg>
      )}
      <Link href={`/books/${slug}/metrics`} prefetch={false} className="bkp-link">
        {t("teaser.all")}
        <ArrowRight aria-hidden="true" />
      </Link>
    </section>
  );
}
