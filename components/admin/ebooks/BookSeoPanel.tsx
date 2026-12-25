"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, Check, X } from "lucide-react";
import { FormSection } from "@/components/admin/kit/form";
import { scoreBookSeo, type BookSeoFields, type SeoCheckStatus } from "@/lib/admin/book-seo-score";
import { bookMetaDescription } from "@/lib/seo/book-seo";

const STATUS: Record<SeoCheckStatus, { icon: typeof Check; tone: string }> = {
  ok: { icon: Check, tone: "pass" },
  warn: { icon: AlertTriangle, tone: "warn" },
  missing: { icon: X, tone: "fail" },
};

/**
 * Live SEO/bibliographic completeness for the admin editor. Read-only mirror of
 * the current form values — it never blocks saving, so legacy records with gaps
 * stay fully editable.
 */
export default function BookSeoPanel({ fields, slug }: { fields: BookSeoFields; slug: string }) {
  const t = useTranslations("adminEbooks.seoPanel");
  const { checks, percent } = scoreBookSeo(fields);
  const description = bookMetaDescription(
    {
      slug,
      title: fields.title,
      description: fields.summary,
      language: fields.language,
      authors: fields.author ? [fields.author] : [],
      category: "",
    },
    "en",
  );

  return (
    <FormSection title={t("title")} description={t("subtitle")}>
      <p className="adm-title">{t("complete", { percent })}</p>
      <ul className="bkf-checks">
        {checks.map((check) => {
          const { icon: Icon, tone } = STATUS[check.status];
          /* The two answers about the summary: none yet, and too short. */
          const hint = check.id === "description" && check.status === "warn" ? "descriptionShort" : check.id;
          return (
            <li key={check.id} data-tone={tone}>
              <Icon strokeWidth={2.5} aria-hidden="true" />
              <div className="min-w-0">
                <p>
                  {t(`check.${check.id}` as "check.title")}
                  <span className="sr-only"> — {t(`state.${check.status}`)}</span>
                  {!check.weighted && <span className="text-text-muted"> ({t("optional")})</span>}
                </p>
                {check.status !== "ok" && <p className="adm-meta">{t(`hint.${hint}` as "hint.title")}</p>}
              </div>
            </li>
          );
        })}
      </ul>
      <div>
        <p className="af-label">{t("googlePreview")}</p>
        <div className="bkf-snippet max-w-[640px]">
          <p>library.ptec.edu.kh › books › {slug || "…"}</p>
          <p>{fields.title.trim() || t("untitled")}</p>
          <p className="line-clamp-2">{description}</p>
        </div>
      </div>
    </FormSection>
  );
}
