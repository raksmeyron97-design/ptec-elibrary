import { cache } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import PublicMetricsPage from "@/components/metrics/public/PublicMetricsPage";
import { metricsMetadata } from "@/components/metrics/public/metadata";
import { Link } from "@/i18n/navigation";
import { langFor } from "@/lib/i18n/script";
import { getPublicJournals } from "@/lib/journals/data";
import { journalTitle } from "@/lib/journals/types";
import { articlePath, journalPath, JOURNALS_PATH } from "@/lib/journals/urls";
import { metricsNotFound } from "@/lib/metrics/public-address";
import { getPublicMetricsArticle } from "@/lib/metrics/public-article";
import { publicMetricsEnabled } from "@/lib/metrics/public-flag";
import { getPublicArticleMetrics } from "@/lib/metrics/public-read";
import { decodeSlugParam } from "@/lib/slug";

// Read on every request: see books/[slug]/metrics.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string; locale: string }> };

const TYPE_LABEL = { article: "typeArticle", review: "typeReview", account: "typeAccount", editorial: "typeEditorial" } as const;

const findArticle = cache(async (slug: string) => (publicMetricsEnabled() ? getPublicMetricsArticle(slug) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, locale } = await params;
  return metricsMetadata("article", await findArticle(decodeSlugParam(slug)), locale);
}

export default async function ArticleMetricsPage({ params }: Props) {
  const { slug: rawSlug, locale } = await params;
  setRequestLocale(locale);
  const slug = decodeSlugParam(rawSlug);
  const article = await findArticle(slug);
  if (!article) return metricsNotFound("article", slug, locale);

  const [metrics, journals, t, tBook] = await Promise.all([
    getPublicArticleMetrics(article.id, article.addedAt, locale),
    getPublicJournals(),
    getTranslations("publicationDetail"),
    getTranslations("bookDetail"),
  ]);
  // A journal that is not public is named, not linked.
  const journal = journals.find((j) => j.id === article.journalId);
  const journalName = journal ? journalTitle(journal, locale) : article.journalName;
  const author = article.authors.join(", ") || null;
  const { mainAction, publisherHref } = article.access;

  return (
    <PublicMetricsPage
      kind="article"
      locale={locale}
      record={{ slug: article.slug, title: article.title, author, coverUrl: article.coverUrl ?? journal?.cover_url ?? null }}
      metrics={metrics}
      trail={[
        { label: t("breadcrumbPublications"), href: JOURNALS_PATH },
        ...(journal ? [{ label: journalTitle(journal, locale), href: journalPath(journal.slug) }] : []),
      ]}
      eyebrow={t(TYPE_LABEL[article.type] ?? "typeArticle")}
      action={
        mainAction === "read"
          ? { href: `${articlePath(article.slug)}#fulltext`, label: t("readArticle") }
          : mainAction === "publisher" && publisherHref
            ? { href: publisherHref, label: t("readAtPublisher"), external: t("opensPublisherNewTab") }
            : null
      }
    >
      {article.titleKm && article.titleKm !== article.title && (
        <p className="bkm-other" lang={langFor(article.titleKm, locale) ?? undefined}>{article.titleKm}</p>
      )}
      {author && <p>{tBook("byAuthor", { author })}</p>}
      {journalName && (
        <p className="bkm-journal">
          {journal ? <Link href={journalPath(journal.slug)}>{journalName}</Link> : journalName}
        </p>
      )}
      {article.citation && <p className="bkm-facts">{article.citation}</p>}
    </PublicMetricsPage>
  );
}
