import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Award, BookOpen } from "lucide-react";
import "@/app/content-metrics.css";
import "@/app/metrics-page.css";
import "@/app/metrics-chart.css";
import "@/app/metrics-map.css";
import "@/app/public-metrics.css";
import MetricsSections from "@/components/metrics/MetricsSections";
import SmartBookCover from "@/components/ui/books/SmartBookCover";
import ShareButton from "@/components/ui/books/ShareButton";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { Link } from "@/i18n/navigation";
import { PUBLIC_MIN_VIEWS } from "@/lib/metrics/public";
import { getBookRank, getPublicBookMetrics, getPublicMetricsBook } from "@/lib/metrics/public-book";
import { publicMetricsEnabled } from "@/lib/metrics/public-flag";
import { METRIC_SECTIONS, metricSectionId } from "@/lib/metrics/sections";
import { hubLinkLabel, resolveSubjectLinks } from "@/lib/resources/connections";
import { dropHreflangWhenNoindex, localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { decodeSlugParam } from "@/lib/slug";
import { getOrgIdentity } from "@/lib/system-settings/config";
import AboutFigures from "./_components/AboutFigures";
import MetricsNav from "./_components/MetricsNav";
import Summary, { SUMMARY_ID } from "./_components/Summary";

// The switch is read on every request. A page built in CI, where it is unset,
// would stay a 404 after the switch is turned on.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; locale: string }> };

/** The headings of the sections, short enough for the list beside them. */
const RAIL_LABEL = {
  views: "chart.title",
  reading: "sections.reading",
  places: "sections.placesTitle",
  readers: "sections.readers",
  related: "sections.related",
} as const;

/** Null when the switch is off, so nothing below runs before the 404. */
const findBook = cache(async (slug: string) => (publicMetricsEnabled() ? getPublicMetricsBook(slug) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug: rawSlug, locale } = await params;
  const book = await findBook(decodeSlugParam(rawSlug));
  if (!book) return { robots: { index: false } };

  const [t, org] = await Promise.all([getTranslations({ locale, namespace: "bookMetrics" }), getOrgIdentity()]);
  const title = t("metaTitle", { title: book.title });
  const description = t("metaDescription", { title: book.title });
  const alternates = localeAlternates(`/books/${book.slug}/metrics`, locale);
  const openGraph = buildOpenGraph({ locale, org, title, description, type: "website", url: alternates.canonical, image: book.coverUrl, imageAlt: book.title });
  // Figures about a record, not a record: links are followed, the page is not
  // indexed, and a noindex page carries no hreflang (lib/seo/alternates.ts).
  return dropHreflangWhenNoindex({
    title,
    description,
    alternates,
    robots: { index: false, follow: true },
    openGraph,
    twitter: buildTwitter({ card: "summary", title, description, images: openGraph.images }),
  });
}

export default async function BookMetricsPage({ params }: Props) {
  const { slug: rawSlug, locale } = await params;
  setRequestLocale(locale);
  const book = await findBook(decodeSlugParam(rawSlug));
  if (!book) notFound();

  const [metrics, [subject], place, t, tBook, tMetrics, tShare] = await Promise.all([
    getPublicBookMetrics(book.id, book.addedAt, locale),
    resolveSubjectLinks([book.category]),
    getBookRank(book.id),
    getTranslations("bookMetrics"),
    getTranslations("bookDetail"),
    getTranslations("contentMetrics"),
    getTranslations("share"),
  ]);

  const nf = numberFormat(locale);
  const enough = metrics.totals.views >= PUBLIC_MIN_VIEWS;
  const subjectLabel = subject ? hubLinkLabel(subject, locale) : book.category;
  const prefix = locale === "km" ? "/km" : "";
  const bookHref = `/books/${book.slug}`;
  const shareUrl = localeAlternates(`${bookHref}/metrics`, locale).canonical;

  const sections = [
    { id: SUMMARY_ID, label: t("summary.title") },
    ...(enough
      ? METRIC_SECTIONS.filter((key) => key !== "reading" || metrics.reading).map((key) => ({
          id: metricSectionId(key),
          label: key === "how" ? t("about.title") : tMetrics(RAIL_LABEL[key]),
        }))
      : [{ id: metricSectionId("how"), label: t("about.title") }]),
  ];
  const about = <AboutFigures metrics={metrics} />;

  return (
    <div className="bkm page-container">
      <BreadcrumbNav className="bkm-trail">
        <Link href="/">{tBook("home")}</Link>
        <span aria-hidden="true">/</span>
        <Link href="/books">{tBook("books")}</Link>
        <span aria-hidden="true">/</span>
        <Link href={bookHref}>{book.title}</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{t("tab")}</span>
      </BreadcrumbNav>

      <div className="bkm-grid">
        <header className="bkm-title">
          {subjectLabel && (
            <p className="bkm-subject">{subject ? <Link href={subject.href}>{subjectLabel}</Link> : subjectLabel}</p>
          )}
          <h1>
            {/* The page is named by its book; the tab below says which part this is. */}
            {book.title}
            <span className="sr-only">: {t("tab")}</span>
          </h1>
          {book.author && <p>{tBook("byAuthor", { author: book.author })}</p>}
          {place && subjectLabel && enough && (
            <p className="bkm-rank">
              <Award aria-hidden="true" />
              <span>
                {place.rank === 1
                  ? t("rankFirst", { subject: subjectLabel })
                  : t("rank", { rank: nf.format(place.rank), peers: nf.format(place.peers), subject: subjectLabel })}
              </span>
            </p>
          )}
        </header>

        <aside className="bkm-side">
          <Link href={bookHref} className="bkm-cover" tabIndex={-1} aria-hidden="true">
            <SmartBookCover coverUrl={book.coverUrl} title={book.title} author={book.author} seed={book.slug} sizes="260px" priority unoptimized />
          </Link>
          <div className="bkm-actions">
            {book.readable && (
              <Link href={`${bookHref}/read`} className="bkm-read">
                <BookOpen aria-hidden="true" /> {tBook("readOnline")}
              </Link>
            )}
            <ShareButton url={shareUrl} title={t("metaTitle", { title: book.title })} className="bkm-share" label={tShare("title")} />
          </div>
          <MetricsNav label={tBook("onThisPage")} sections={sections} />
        </aside>

        <div className="bkm-main">
          <nav className="bkm-tabs" aria-label={t("parts")}>
            <Link href={bookHref}>{t("book")}</Link>
            <span aria-current="page">{t("tab")}</span>
          </nav>

          <Summary metrics={metrics} enough={enough} />
          {enough ? (
            <MetricsSections metrics={metrics} relatedHref={(related) => `${prefix}/books/${related.slug}/metrics`} about={about} />
          ) : (
            <div className="cm cmp">
              <section className="cmp-section">
                <h2>{t("few.title")}</h2>
                <p className="cmp-note">{t("few.text", { min: nf.format(PUBLIC_MIN_VIEWS) })}</p>
              </section>
              {about}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
