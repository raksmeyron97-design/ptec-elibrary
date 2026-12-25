import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Pencil } from "lucide-react";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { Check, Finding } from "@/components/admin/insights/parts";
import type { SeoHealthResult, SeoIssueCode, SeoResourceType } from "@/lib/seo/health";

// Read-only SEO health check (§25): SEO/Scholar issues over published,
// indexable resources: non-unique titles, missing social images, and the
// citation_* metadata Scholar needs on theses and publications.

const ISSUE_LABEL_KEY: Record<SeoIssueCode, string> = {
  duplicate_title: "issue.duplicateTitle",
  missing_social_image: "issue.missingSocialImage",
  scholar_missing_author: "issue.scholarMissingAuthor",
  scholar_missing_date: "issue.scholarMissingDate",
  scholar_missing_abstract: "issue.scholarMissingAbstract",
};

const TYPE_LABEL_KEY: Record<SeoResourceType, string> = {
  book: "type.book",
  research: "type.research",
  publication: "type.publication",
  learning_path: "type.learningPath",
  catalog: "type.catalog",
  post: "type.post",
};

export default async function SeoHealthAudit({ data }: { data: SeoHealthResult }) {
  const [t, locale] = await Promise.all([getTranslations("adminDataQuality.seo"), getLocale()]);
  const nf = numberFormat(locale);
  const { findings, counts } = data;

  return (
    <Check
      title={t("title")}
      note={t("subtitle", { resources: nf.format(counts.resourcesChecked), scholarly: nf.format(counts.scholarlyChecked) })}
      ok={counts.total === 0}
      result={counts.total === 0 ? t("healthyTitle") : t("toFix", { count: nf.format(counts.total) })}
    >
      {counts.total === 0 ? (
        <p>{t("healthyBody")}</p>
      ) : (
        <>
          <p>
            {[
              counts.high > 0 && t("high", { count: nf.format(counts.high) }),
              counts.medium > 0 && t("medium", { count: nf.format(counts.medium) }),
              counts.total > findings.length && t("showing", { shown: nf.format(findings.length), total: nf.format(counts.total) }),
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
          <ul className="ains-list">
            {findings.map((f) => (
              <Finding key={`${f.type}-${f.id}-${f.issue}`} title={f.title} note={`${t(TYPE_LABEL_KEY[f.type])}: ${t(ISSUE_LABEL_KEY[f.issue])}`}>
                <span className={`adm-word adm-word--${f.severity === "high" ? "bad" : "wait"}`}>
                  {t(f.severity === "high" ? "levelHigh" : "levelMedium")}
                </span>
                <Link href={f.editUrl} className="adm-act" title={t("edit")} aria-label={t("editAria", { title: f.title })}>
                  <Pencil aria-hidden="true" />
                </Link>
              </Finding>
            ))}
          </ul>
        </>
      )}
    </Check>
  );
}
