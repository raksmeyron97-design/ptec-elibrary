import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { dateTimeFormat, middayOf, numberFormat } from "@/components/admin/dashboard/formatters";
import SmartBookCover from "@/components/ui/books/SmartBookCover";
import { metricSectionId } from "@/lib/metrics/sections";
import { MIN_GROUP, type ContentMetrics, type MetricSplit } from "@/lib/metrics/types";
import CountryMap from "./CountryMap";
import ReachChart from "./ReachChart";
import ViewsChart from "./ViewsChart";

const FULL_DAY = { day: "numeric", month: "short", year: "numeric" } as const;

/**
 * How one book is read, from the graph down to how it is counted. The admin
 * page and, later, the public one draw this same block inside their own head.
 */
export default function MetricsSections({
  metrics,
  relatedHref,
}: {
  metrics: ContentMetrics;
  /** Where a related book's own figures are. */
  relatedHref: (id: string) => string;
}) {
  const t = useTranslations("contentMetrics.sections");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const { countries, related } = metrics;

  return (
    <div className="cm cmp">
      <section id={metricSectionId("views")} className="cmp-section" aria-label={t("views")}>
        <ViewsChart metrics={metrics} locale={locale} />
      </section>

      <section id={metricSectionId("reading")} className="cmp-section" aria-labelledby="metrics-reading-title">
        <h2 id="metrics-reading-title">{t("reading")}</h2>
        <p className="cmp-note">{t("readingNote")}</p>
        {metrics.totals.views + metrics.totals.opens === 0 ? (
          <p className="cmp-quiet">{t("nothingYet")}</p>
        ) : (
          <div className="cmp-cols">
            <Funnel metrics={metrics} />
            <div>
              <h3>{t("reach")}</h3>
              {metrics.reading ? (
                <ReachChart reading={metrics.reading} locale={locale} />
              ) : (
                <p className="cmp-quiet">{t("fewReaders", { min: nf.format(MIN_GROUP) })}</p>
              )}
            </div>
          </div>
        )}
      </section>

      <section id={metricSectionId("places")} className="cmp-section" aria-labelledby="metrics-places-title">
        <h2 id="metrics-places-title">{t("placesTitle")}</h2>
        {countries.recorded === 0 ? (
          <p className="cmp-quiet">{t("noCountries")}</p>
        ) : (
          <CountryMap countries={countries} total={metrics.totals.views} locale={locale} />
        )}
      </section>

      <section id={metricSectionId("readers")} className="cmp-section" aria-labelledby="metrics-readers-title">
        <h2 id="metrics-readers-title">{t("readersTitle")}</h2>
        <div className="cmp-cols cmp-cols--three">
          <Split name="entry" split={metrics.entry} total={metrics.totals.views} />
          <Split name="device" split={metrics.device} total={metrics.totals.views} />
          <Split name="locale" split={metrics.locale} total={metrics.totals.views} />
        </div>
      </section>

      <section id={metricSectionId("related")} className="cmp-section" aria-labelledby="metrics-related-title">
        <h2 id="metrics-related-title">{t("relatedTitle")}</h2>
        {related.length === 0 ? (
          <p className="cmp-quiet">{t("noRelated")}</p>
        ) : (
          <>
            <p className="cmp-note">{t("relatedNote")}</p>
            <ul className="cmp-books">
              {related.map((book) => (
                <li key={book.id}>
                  <Link href={relatedHref(book.id)}>
                    <span className="cmp-cover" aria-hidden="true">
                      <SmartBookCover coverUrl={book.coverUrl} title={book.title} author={book.author} seed={book.id} sizes="132px" unoptimized />
                    </span>
                    <strong>{book.title}</strong>
                    <span className="cmp-small">{t("inCommon", { count: book.readers, shown: nf.format(book.readers) })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <HowWeCount since={countries.since} />
    </div>
  );
}

/** Viewed, opened, reached half, finished. The last two exist only for
 *  signed-in readers, so they are scaled to everyone and say so. */
function Funnel({ metrics }: { metrics: ContentMetrics }) {
  const t = useTranslations("contentMetrics.sections");
  const nf = numberFormat(useLocale());
  const { totals, reading } = metrics;
  const half = reading?.reach.find((r) => r.percent === 50)?.share ?? 0;
  const steps = [
    { key: "viewed", count: totals.views, estimate: false },
    { key: "opened", count: totals.opens, estimate: false },
    ...(reading
      ? [
          { key: "half", count: Math.round((totals.opens * half) / 100), estimate: true },
          { key: "finished", count: Math.round((totals.opens * reading.finished) / reading.readers), estimate: true },
        ]
      : []),
  ] as const;

  return (
    <div>
      <h3>{t("funnel")}</h3>
      <p className="cmp-note">{reading ? t("funnelNote", { count: reading.readers, shown: nf.format(reading.readers) }) : t("funnelShort")}</p>
      <ul className="cmp-bars">
        {steps.map((step) => (
          <Bar
            key={step.key}
            label={t(`steps.${step.key}`)}
            main={step.estimate ? t("about", { shown: nf.format(step.count) }) : nf.format(step.count)}
            side={step.key === "viewed" || totals.views === 0 ? null : percentOf(step.count, totals.views, nf)}
            width={totals.views ? (step.count / totals.views) * 100 : 0}
          />
        ))}
      </ul>
    </div>
  );
}

const SPLIT_KEYS = {
  entry: ["search", "social", "referral", "direct", "internal"],
  device: ["phone", "tablet", "computer"],
  locale: ["km", "en"],
} as const;

function Split({ name, split, total }: { name: keyof typeof SPLIT_KEYS; split: MetricSplit; total: number }) {
  const t = useTranslations("contentMetrics.split");
  const nf = numberFormat(useLocale());
  const known: readonly string[] = SPLIT_KEYS[name];
  const largest = split.parts[0]?.count ?? 0;
  const missing = Math.max(0, total - split.recorded);

  return (
    <div>
      <h3>{t(`${name}.title`)}</h3>
      {split.recorded < MIN_GROUP ? (
        <p className="cmp-quiet">{split.recorded === 0 ? t("nothing") : t("few", { min: nf.format(MIN_GROUP) })}</p>
      ) : (
        <>
          <ul className="cmp-bars cmp-bars--thin">
            {split.parts.map((part) => (
              <Bar
                key={part.key}
                label={known.includes(part.key) ? t(`${name}.${part.key}`) : part.key}
                main={percentOf(part.count, split.recorded, nf)}
                side={nf.format(part.count)}
                width={(part.count / largest) * 100}
              />
            ))}
          </ul>
          {missing > 0 && <p className="cmp-small cmp-missing">{t(`${name}.missing`, { count: missing, shown: nf.format(missing) })}</p>}
        </>
      )}
    </div>
  );
}

function Bar({ label, main, side, width }: { label: string; main: string; side: string | null; width: number }) {
  return (
    <li>
      <span className="cmp-bar-text">
        <span>{label}</span>
        <span>
          <b>{main}</b>
          {side && <small> {side}</small>}
        </span>
      </span>
      <span className="cmp-bar" aria-hidden="true">
        <span style={{ width: `${Math.min(100, width)}%` }} />
      </span>
    </li>
  );
}

/** A part that rounds to nothing is still somebody: "<1%", never "0%". */
function percentOf(part: number, whole: number, nf: Intl.NumberFormat): string {
  const percent = whole > 0 ? (part / whole) * 100 : 0;
  return percent > 0 && percent < 1 ? "<1%" : `${nf.format(Math.round(percent))}%`;
}

function HowWeCount({ since }: { since: string | null }) {
  const t = useTranslations("contentMetrics.how");
  const locale = useLocale();
  const date = since ? dateTimeFormat(locale, FULL_DAY).format(middayOf(since)) : null;
  return (
    <section id={metricSectionId("how")} className="cmp-section" aria-labelledby="metrics-how-title">
      <h2 id="metrics-how-title">{t("title")}</h2>
      <dl className="cmp-how">
        <div>
          <dt>{t("views")}</dt>
          <dd>{t("viewsText")}</dd>
        </div>
        <div>
          <dt>{t("reading")}</dt>
          <dd>{t("readingText")}</dd>
        </div>
        <div>
          <dt>{t("places")}</dt>
          <dd>{date ? t("placesText", { date }) : t("placesNone")}</dd>
        </div>
      </dl>
    </section>
  );
}
