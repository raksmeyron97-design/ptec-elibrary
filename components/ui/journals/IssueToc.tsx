// An issue's table of contents — the main content of a journal's own homepage
// and the whole of an issue page. One component for both, so the two pages
// cannot list the same issue differently.
//
// Articles are grouped by type, in printed order, with the page numbers in a
// column on the right. No boxes: a hairline between the rows of a group.
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import ArticleAccessLabel from "@/components/ui/publications/ArticleAccessLabel";
import type { Publication } from "@/lib/publications";
import { groupByArticleType } from "@/lib/journals/toc";
import { articlePath } from "@/lib/journals/urls";
import { authorList } from "@/lib/citations";
import { langFor } from "@/lib/i18n/script";
import { doiUrl } from "@/lib/seo/identifiers";

export default async function IssueToc({
  articles,
  locale,
  limit,
}: {
  articles: readonly Publication[];
  locale: string;
  /** Show at most this many; the caller links to the full issue. */
  limit?: number;
}) {
  const t = await getTranslations({ locale, namespace: "journals" });
  const groups = groupByArticleType(limit ? articles.slice(0, limit) : articles);
  // The page already says "articles": a lone "Articles" heading adds nothing.
  const headed = groups.length > 1 || (groups.length === 1 && groups[0].type !== "article");
  const TitleTag = headed ? "h4" : "h3";

  return (
    <div className="space-y-7">
      {groups.map((group) => (
        <div key={group.type}>
          {headed && (
            <h3 className="text-[15px] font-semibold text-accent-text">
              {t.has(`tocGroup.${group.type}`) ? t(`tocGroup.${group.type}`) : group.type}
            </h3>
          )}
          <ol className="divide-y divide-divider">
            {group.articles.map((a) => {
              const authors = authorList(a).join(", ");
              const doiHref = doiUrl(a.doi);
              const range = a.page_start ? [a.page_start, a.page_end].filter(Boolean).join("–") : null;
              return (
                <li key={a.id} className="flex justify-between gap-4 py-4 sm:gap-6">
                  <div className="min-w-0">
                    <TitleTag
                      lang={langFor(a.title, locale) ?? undefined}
                      className="break-words text-[17px] font-semibold leading-[1.4] [&:lang(km)]:leading-[1.65]"
                    >
                      <Link
                        href={articlePath(a.slug)}
                        className="focus-field rounded-sm text-brand underline-offset-[3px] hover:underline"
                      >
                        {a.title}
                      </Link>
                    </TitleTag>
                    {authors && (
                      <p lang={langFor(authors, locale) ?? undefined} className="mt-1 text-[15px] text-text-body">
                        {authors}
                      </p>
                    )}
                    <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px]">
                      <ArticleAccessLabel article={a} />
                      {doiHref && (
                        <a
                          href={doiHref}
                          rel="noopener noreferrer"
                          className="focus-field inline-flex min-h-6 items-center rounded-sm text-text-muted [overflow-wrap:anywhere] hover:text-brand hover:underline"
                        >
                          {doiHref}
                        </a>
                      )}
                    </p>
                  </div>
                  {range ? (
                    <span className="shrink-0 text-right text-[15px] tabular-nums text-text-muted">
                      <span aria-hidden="true">{range}</span>
                      <span className="sr-only">{t("pages", { range })}</span>
                    </span>
                  ) : a.article_no ? (
                    <span className="shrink-0 text-right text-[15px] tabular-nums text-text-muted">
                      {t("articleNumber", { n: a.article_no })}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}
