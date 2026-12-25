"use client";

import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, Check } from "lucide-react";
import type { ReviewItem } from "@/app/actions/review";
import type { ChecklistItem } from "@/lib/metadata-quality";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { useLanguageName } from "./record-info";

/** The fields a citation cannot do without, as lib/metadata-quality.ts reads them. */
const CITED = ["title", "author", "year"];

/** Problems first, each with what to do about it; what is fine follows quietly. */
export default function MetadataChecklist({ item }: { item: ReviewItem }) {
  const t = useTranslations("adminReview.checklist");
  const tDetails = useTranslations("adminReview.details");
  const tLicense = useTranslations("adminReview.licenses");
  const nf = numberFormat(useLocale());
  const languageName = useLanguageName();

  const checks = item.quality.items;
  const problems = checks.filter((c) => c.status !== "ok");
  // The title is already the heading above.
  const fine = checks.filter((c) => c.status === "ok" && c.key !== "title");

  function problem({ key, status, required }: ChecklistItem): { value: string; hint?: string } {
    if (status === "missing") return { value: required ? t("missingRequired") : t("missing") };
    switch (key) {
      case "description":
        return { value: t("tooShort"), hint: t("hints.description") };
      case "license":
        return { value: t("notKnown"), hint: t("hints.license") };
      case "year":
        return { value: t("looksWrong"), hint: t("hints.year") };
      case "pages":
        return { value: t("notCounted") };
      case "citation": {
        const fields = checks.filter((c) => CITED.includes(c.key) && c.status !== "ok").map((c) => t(`fields.${c.key}`));
        return { value: t("incomplete"), hint: t("hints.citation", { fields: fields.join(", ") }) };
      }
      default:
        return { value: t("incomplete") };
    }
  }

  function value(key: string): string {
    const { facts } = item;
    const known: Record<string, string | null> = {
      author: item.author,
      language: languageName(facts.language),
      year: facts.year,
      license: item.license && tLicense.has(item.license) ? tLicense(item.license) : item.license,
      category: facts.category,
      institution: facts.department,
      isbn: facts.isbn,
      pages: facts.pages ? nf.format(facts.pages) : null,
      advisor: facts.advisor,
      doi: facts.doi,
      file_size: facts.fileSizeKb ? t("megabytes", { size: (facts.fileSizeKb / 1024).toFixed(1) }) : null,
      citation: t("complete"),
    };
    return known[key] || t("added");
  }

  return (
    <section className="rev-part">
      <div className="rev-part-head">
        <h3>{tDetails("checklist")}</h3>
        <span className={problems.length ? "rev-warn" : "adm-meta"}>{t("toCheck", { count: problems.length })}</span>
      </div>
      {problems.length > 0 && (
        <ul>
          {problems.map((c) => {
            const { value: word, hint } = problem(c);
            return (
              <li key={c.key} className="rev-check" data-bad={c.required && c.status === "missing" ? "" : undefined}>
                <AlertTriangle aria-hidden="true" />
                <strong>{t(`fields.${c.key}`)}</strong>
                <div>
                  <p className="rev-check-word">{word}</p>
                  {hint && <p className="adm-meta">{hint}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <ul className="rev-fine">
        {fine.map((c) => (
          <li key={c.key} className="rev-check">
            <Check aria-hidden="true" />
            <span className="adm-meta">{t(`fields.${c.key}`)}</span>
            <span>{value(c.key)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
