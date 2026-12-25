import { cache } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Award } from "lucide-react";
import PublicMetricsPage from "@/components/metrics/public/PublicMetricsPage";
import { metricsMetadata } from "@/components/metrics/public/metadata";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { Link } from "@/i18n/navigation";
import { PUBLIC_MIN_VIEWS } from "@/lib/metrics/public";
import { metricsNotFound } from "@/lib/metrics/public-address";
import { getBookRank, getPublicBookMetrics, getPublicMetricsBook } from "@/lib/metrics/public-book";
import { publicMetricsEnabled } from "@/lib/metrics/public-flag";
import { hubLinkLabel, resolveSubjectLinks } from "@/lib/resources/connections";
import { decodeSlugParam } from "@/lib/slug";

// The switch is read on every request. A page built in CI, where it is unset,
// would stay a 404 after the switch is turned on.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; locale: string }> };

/** Null when the switch is off, so nothing below runs before the 404. */
const findBook = cache(async (slug: string) => (publicMetricsEnabled() ? getPublicMetricsBook(slug) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, locale } = await params;
  return metricsMetadata("book", await findBook(decodeSlugParam(slug)), locale);
}

export default async function BookMetricsPage({ params }: Props) {
  const { slug: rawSlug, locale } = await params;
  setRequestLocale(locale);
  const slug = decodeSlugParam(rawSlug);
  const book = await findBook(slug);
  if (!book) return metricsNotFound("book", slug, locale);

  const [metrics, [subject], place, t, tBook] = await Promise.all([
    getPublicBookMetrics(book.id, book.addedAt, locale),
    resolveSubjectLinks([book.category]),
    getBookRank(book.id),
    getTranslations("publicMetrics"),
    getTranslations("bookDetail"),
  ]);
  const nf = numberFormat(locale);
  const subjectLabel = subject ? hubLinkLabel(subject, locale) : book.category;

  return (
    <PublicMetricsPage
      kind="book"
      locale={locale}
      record={book}
      metrics={metrics}
      trail={[{ label: tBook("books"), href: "/books" }]}
      eyebrow={subject ? <Link href={subject.href}>{subjectLabel}</Link> : subjectLabel}
      action={book.readable ? { href: `/books/${book.slug}/read`, label: tBook("readOnline") } : null}
    >
      {book.author && <p>{tBook("byAuthor", { author: book.author })}</p>}
      {place && subjectLabel && metrics.totals.views >= PUBLIC_MIN_VIEWS && (
        <p className="bkm-rank">
          <Award aria-hidden="true" />
          <span>
            {place.rank === 1
              ? t("rankFirst", { subject: subjectLabel })
              : t("rank", { rank: nf.format(place.rank), peers: nf.format(place.peers), subject: subjectLabel })}
          </span>
        </p>
      )}
    </PublicMetricsPage>
  );
}
