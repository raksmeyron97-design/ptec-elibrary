import { useLocale, useTranslations } from "next-intl";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import SmartBookCover from "@/components/ui/books/SmartBookCover";
import { Link } from "@/i18n/navigation";
import { langFor } from "@/lib/i18n/script";
import type { JournalArticle } from "@/lib/metrics/public-journal";
import { metricSectionId } from "@/lib/metrics/sections";

/** The journal's articles by views, each leading to its own figures. */
export default function JournalArticles({ articles, cover, hrefOf }: {
  articles: JournalArticle[];
  /** The journal's cover, for an article without one. */
  cover: string | null;
  hrefOf: (slug: string) => string;
}) {
  const t = useTranslations("publicMetrics.articles");
  const locale = useLocale();
  const nf = numberFormat(locale);
  return (
    <section id={metricSectionId("articles")} className="cmp-section" aria-labelledby="metrics-articles-title">
      <h2 id="metrics-articles-title">{t("title")}</h2>
      <p className="cmp-note">{t("note")}</p>
      <ol className="bkm-articles">
        {articles.map((article) => (
          <li key={article.id}>
            <Link href={hrefOf(article.slug)} prefetch={false}>
              <span className="bkm-thumb" aria-hidden="true">
                <SmartBookCover coverUrl={article.coverUrl ?? cover} title={article.title} seed={article.id} sizes="48px" unoptimized />
              </span>
              <strong lang={langFor(article.title, locale) ?? undefined}>{article.title}</strong>
              <span>{t("views", { count: article.views, shown: nf.format(article.views) })}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
