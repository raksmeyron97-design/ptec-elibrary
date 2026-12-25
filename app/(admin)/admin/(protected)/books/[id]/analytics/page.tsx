import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BookOpen, ChartLine, ExternalLink, Pencil } from "lucide-react";
import BooksBreadcrumb from "@/components/admin/ebooks/BooksBreadcrumb";
import { dateTimeFormat, numberFormat } from "@/components/admin/dashboard/formatters";
import { PageHeader } from "@/components/admin/kit";
import "@/app/admin-book-analytics.css";
import MetricsSections from "@/components/metrics/MetricsSections";
import SmartBookCover from "@/components/ui/books/SmartBookCover";
import { EBOOKS_BASE_PATH } from "@/lib/admin/ebooks-url";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { bookLanguageCode } from "@/lib/books/language";
import { getContentMetrics } from "@/lib/metrics/content-metrics";
import { publicMetricsEnabled } from "@/lib/metrics/public-flag";
import BookPicker from "./_components/BookPicker";
import ExportFigures from "./_components/ExportFigures";
import Figures from "./_components/Figures";
import SectionTabs from "./_components/SectionTabs";
import { analyticsHref } from "./_components/href";

export const metadata = { title: "Book Analytics - PTEC Library" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** One answer from the database holds this many, and a longer menu helps nobody. */
const PICKER_LIMIT = 1000;

export default async function BookAnalyticsPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, can } = await requireRouteAccess("books.analytics");
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const [{ data: book, error }, others, locale, t] = await Promise.all([
    supabase
      .from("books")
      .select("id, title, slug, language, pages, cover_url, created_at, is_published, authors(name)")
      .eq("id", id)
      .maybeSingle(),
    supabase
      .from("books")
      .select("id, title")
      .order("view_count", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .limit(PICKER_LIMIT),
    getLocale(),
    getTranslations("adminBookAnalytics"),
  ]);
  if (error) throw new Error(`Book analytics: book failed: ${error.message}`);
  if (others.error) throw new Error(`Book analytics: book list failed: ${others.error.message}`);
  if (!book) notFound();

  const metrics = await getContentMetrics("book", book.id, { since: book.created_at, locale });

  const author = Array.isArray(book.authors) ? book.authors[0] : (book.authors as { name: string | null } | null);
  const code = bookLanguageCode(book.language);
  const facts = [
    code === "km" || code === "en" ? t(`language.${code}`) : book.language,
    // The column defaults to 1, so 1 means that nobody has counted them.
    book.pages > 1 ? t("pages", { count: book.pages, shown: numberFormat(locale).format(book.pages) }) : null,
    t("added", {
      date: dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(book.created_at)),
    }),
  ].filter(Boolean);

  const options = others.data.map((b) => ({ value: b.id as string, label: b.title as string }));
  if (!options.some((o) => o.value === book.id)) options.unshift({ value: book.id, label: book.title });

  return (
    <div className="adm-page cma">
      <PageHeader
        breadcrumb={<BooksBreadcrumb current={t("title")} />}
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <ExportFigures days={metrics.days} name={`${book.slug}-${metrics.today}`} />
            <Link href={EBOOKS_BASE_PATH} className="cma-all">
              <BookOpen aria-hidden="true" /> {t("allBooks")}
            </Link>
          </>
        }
      />
      <Figures metrics={metrics} />
      <SectionTabs key={book.id} />

      <section className="cma-book" aria-label={t("book")}>
        {/* No title on a drawn cover this small: it would be cut, and it is printed beside it. */}
        <span className="cma-cover" aria-hidden="true">
          <SmartBookCover coverUrl={book.cover_url} title="" seed={book.id} variant="thumbnail" sizes="84px" unoptimized />
        </span>
        <div className="cma-about">
          <h2>{book.title}</h2>
          {author?.name && <p>{author.name}</p>}
          <p>{facts.join(t("comma"))}</p>
          <div className="cma-links">
            {can("books.edit") && (
              <Link href={`/admin/edit/${book.id}`} className="adm-link">
                <Pencil aria-hidden="true" /> {t("edit")}
              </Link>
            )}
            {book.is_published && (
              <Link href={`/books/${book.slug}`} target="_blank" className="adm-link">
                <ExternalLink aria-hidden="true" /> {t("publicPage")}
              </Link>
            )}
            {book.is_published && publicMetricsEnabled() && (
              <Link href={`/books/${book.slug}/metrics`} target="_blank" className="adm-link">
                <ChartLine aria-hidden="true" /> {t("publicMetrics")}
              </Link>
            )}
          </div>
        </div>
        <BookPicker current={book.id} options={options} />
      </section>

      <MetricsSections metrics={metrics} relatedHref={(related) => analyticsHref(related.id)} />
    </div>
  );
}
