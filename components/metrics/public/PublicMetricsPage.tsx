import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { BookOpen, ExternalLink } from "lucide-react";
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
import { langFor } from "@/lib/i18n/script";
import { PUBLIC_MIN_VIEWS } from "@/lib/metrics/public";
import { metricsPath, recordPath } from "@/lib/metrics/public-address";
import type { JournalArticle } from "@/lib/metrics/public-journal";
import { METRIC_SECTIONS, metricSectionId } from "@/lib/metrics/sections";
import type { MetricsKind, PublicMetrics } from "@/lib/metrics/types";
import { localeAlternates } from "@/lib/seo/alternates";
import AboutFigures from "./AboutFigures";
import JournalArticles from "./JournalArticles";
import MetricsNav from "./MetricsNav";
import Summary, { SUMMARY_ID } from "./Summary";

/** The headings of the sections, short enough for the list beside them. */
const RAIL_LABEL = {
  views: "chart.title",
  reading: "sections.reading",
  places: "sections.placesTitle",
  readers: "sections.readers",
  related: "sections.relatedShort",
} as const;

/**
 * The public metrics page of any record: its head, the way back, the shared
 * sections. What differs between a book, a thesis, an article and a journal
 * comes in as props; what is not recorded for a kind is left out.
 */
export default async function PublicMetricsPage({ kind, locale, record, metrics, trail, eyebrow, action, children, journal }: {
  kind: MetricsKind;
  locale: string;
  record: { slug: string; title: string; author: string | null; coverUrl: string | null };
  metrics: PublicMetrics;
  /** Between the home page and the record. */
  trail: { label: string; href: string }[];
  eyebrow: ReactNode;
  /** The main button, when a visitor without an account can use it. */
  action?: { href: string; label: string; external?: string } | null;
  /** The lines under the title. */
  children?: ReactNode;
  journal?: { count: number; articles: JournalArticle[] };
}) {
  const [t, tPage, tMetrics, tShare] = await Promise.all([
    getTranslations("publicMetrics"),
    getTranslations("bookDetail"),
    getTranslations("contentMetrics"),
    getTranslations("share"),
  ]);

  const nf = numberFormat(locale);
  const enough = metrics.totals.views >= PUBLIC_MIN_VIEWS;
  const prefix = locale === "km" ? "/km" : "";
  const recordHref = recordPath(kind, record.slug);
  const articles = journal?.articles ?? [];

  const has = (key: (typeof METRIC_SECTIONS)[number]) =>
    key === "reading" ? metrics.reading !== null : key === "related" ? kind === "book" || metrics.related.length > 0 : true;
  const sections = [
    { id: SUMMARY_ID, label: t("summary.title") },
    ...(enough
      ? METRIC_SECTIONS.flatMap((key) =>
          key === "how" || !has(key) ? [] : [{ id: metricSectionId(key), label: tMetrics(RAIL_LABEL[key], { kind }) }],
        )
      : []),
    ...(articles.length > 0 ? [{ id: metricSectionId("articles"), label: t("articles.title") }] : []),
    { id: metricSectionId("how"), label: t("about.title") },
  ];
  const about = <AboutFigures kind={kind} metrics={metrics} />;
  const list = articles.length > 0 && (
    <JournalArticles articles={articles} cover={record.coverUrl} hrefOf={(slug) => metricsPath("article", slug)} />
  );

  return (
    <div className="bkm page-container">
      <BreadcrumbNav className="bkm-trail">
        <Link href="/">{tPage("home")}</Link>
        <span aria-hidden="true">/</span>
        {[...trail, { label: record.title, href: recordHref }].flatMap((step) => [
          <Link key={step.href} href={step.href}>{step.label}</Link>,
          <span key={`${step.href}/`} aria-hidden="true">/</span>,
        ])}
        <span aria-current="page">{t("tab")}</span>
      </BreadcrumbNav>

      <div className="bkm-grid">
        <header className="bkm-title">
          {eyebrow && <p className="bkm-subject">{eyebrow}</p>}
          <h1 lang={langFor(record.title, locale) ?? undefined}>
            {/* The page is named by its record; the tab below says which part this is. */}
            {record.title}
            <span className="sr-only" lang={locale}>: {t("tab")}</span>
          </h1>
          {children}
        </header>

        <aside className="bkm-side">
          <Link href={recordHref} className="bkm-cover" tabIndex={-1} aria-hidden="true">
            <SmartBookCover coverUrl={record.coverUrl} title={record.title} author={record.author} seed={record.slug} sizes="260px" priority unoptimized />
          </Link>
          <div className="bkm-actions">
            {action && (action.external ? (
              <a href={action.href} className="bkm-read" target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden="true" /> {action.label}
                <span className="sr-only"> ({action.external})</span>
              </a>
            ) : (
              <Link href={action.href} className="bkm-read">
                <BookOpen aria-hidden="true" /> {action.label}
              </Link>
            ))}
            <ShareButton
              url={localeAlternates(metricsPath(kind, record.slug), locale).canonical}
              title={t("metaTitle", { title: record.title })}
              className="bkm-share"
              label={tShare("title")}
            />
          </div>
          <MetricsNav label={tPage("onThisPage")} sections={sections} />
        </aside>

        <div className="bkm-main">
          <nav className="bkm-tabs" aria-label={t("parts", { kind })}>
            <Link href={recordHref}>{t("record", { kind })}</Link>
            <span aria-current="page">{t("tab")}</span>
          </nav>

          <Summary kind={kind} metrics={metrics} enough={enough} articles={journal?.count} />
          {enough ? (
            <MetricsSections
              kind={kind}
              metrics={metrics}
              relatedHref={(related) => `${prefix}${metricsPath(related.kind, related.slug)}`}
              about={about}
            >
              {list}
            </MetricsSections>
          ) : (
            <div className="cm cmp">
              <section className="cmp-section">
                <h2>{t("few.title")}</h2>
                <p className="cmp-note">{t("few.text", { kind, min: nf.format(PUBLIC_MIN_VIEWS) })}</p>
              </section>
              {list}
              {about}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
