import { getTranslations } from "next-intl/server";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { langFor } from "@/lib/i18n/script";
import { articlePath } from "@/lib/journals/urls";

export type ArticleNeighbour = { slug: string; title: string; title_km: string | null };

/**
 * Previous / next article in the issue's printed order, at the end of the
 * article.
 *
 * The neighbours come from `issueNeighbours()` (lib/journals/order.ts), the
 * same comparator the issue's contents are sorted by, so this never invents an
 * order. An article outside a public issue has none and this renders nothing.
 */
export default async function ArticlePrevNext({
  previous,
  next,
  locale,
}: {
  previous: ArticleNeighbour | null;
  next: ArticleNeighbour | null;
  locale: string;
}) {
  if (!previous && !next) return null;
  const t = await getTranslations("publicationDetail");
  const link = "focus-field group flex flex-col gap-0.5 rounded-sm py-1";
  const kicker = "inline-flex items-center gap-1.5 text-[14px] text-text-muted";
  const title = "font-record text-[17px] font-semibold leading-[1.35] text-brand group-hover:underline [&:lang(km)]:leading-[1.7]";
  return (
    <nav aria-label={t("issueNavLabel")} className="mt-8 grid gap-4 border-t border-divider pt-5 sm:grid-cols-2 sm:gap-8 lg:mt-10">
      {previous && (
        <Link href={articlePath(previous.slug)} className={link}>
          <span className={kicker}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            {t("previousArticle")}
          </span>
          <span lang={langFor(previous.title, locale) ?? undefined} className={title}>{previous.title}</span>
        </Link>
      )}
      {next && (
        <Link href={articlePath(next.slug)} className={`${link} sm:col-start-2 sm:items-end sm:text-right`}>
          <span className={kicker}>
            {t("nextArticle")}
            <ArrowRight className="size-4" aria-hidden="true" />
          </span>
          <span lang={langFor(next.title, locale) ?? undefined} className={title}>{next.title}</span>
        </Link>
      )}
    </nav>
  );
}
