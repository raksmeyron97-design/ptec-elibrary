import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { langFor } from "@/lib/i18n/script";
import { JOURNALS_PATH } from "@/lib/journals/urls";

/** Terms as plain links in a sentence; each filters the article list, as it always did. */
export function TermLinks({ terms, param, locale }: { terms: string[]; param: "keyword" | "subject"; locale: string }) {
  return terms.map((term, i) => (
    <span key={`${i}-${term}`}>
      <Link
        href={`${JOURNALS_PATH}?${param}=${encodeURIComponent(term)}`}
        lang={langFor(term, locale) ?? undefined}
        className="focus-field rounded-sm text-brand hover:underline"
      >
        {term}
      </Link>
      {i < terms.length - 1 && ", "}
    </span>
  ));
}

/** Keywords, directly after the abstract. Subjects are a row of Details. */
export default async function ArticleKeywords({ keywords, className = "" }: { keywords: string[]; className?: string }) {
  const terms = keywords.map((k) => k.trim()).filter(Boolean);
  if (terms.length === 0) return null;
  const t = await getTranslations("publicationDetail");
  const locale = await getLocale();
  return (
    <p className={`text-[15px] leading-[1.75] text-text-body ${className}`}>
      <strong className="mr-1 font-semibold text-text-heading">{t("keywordsLabel")}</strong>{" "}
      <TermLinks terms={terms} param="keyword" locale={locale} />
    </p>
  );
}
