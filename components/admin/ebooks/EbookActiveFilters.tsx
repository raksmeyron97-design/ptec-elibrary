"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { isSet, type EbookFilterOptions, type EbookFiltersValue } from "@/components/admin/ebooks/EbookFilters";
import { languageLabel } from "@/components/admin/ebooks/language-label";
import type { EbookOption } from "@/lib/admin/ebooks-shared";
import { EBOOKS_BASE_PATH, withUpdatedParams } from "@/lib/admin/ebooks-url";

/** "Showing 12 e-books", each filter in use as a word that removes it, and the
 *  way out of all of them. */
export default function EbookActiveFilters({
  total,
  value,
  options,
}: {
  total: number;
  value: EbookFiltersValue;
  options: EbookFilterOptions;
}) {
  const searchParams = useSearchParams();
  const t = useTranslations("adminEbooks");
  const labelOf = (list: EbookOption[], v: string) => list.find((o) => o.value === v)?.label ?? v;
  // An address typed by hand can carry any value; it is shown as it is.
  const word = (group: string, v: string) => (t.has(`${group}.${v}`) ? t(`${group}.${v}`) : v);

  const filters: [key: keyof EbookFiltersValue, label: string][] = [
    ["status", t("filters.statusChip", { label: word("status", value.status) })],
    ["dept", t("filters.deptChip", { label: labelOf(options.departments, value.dept) })],
    ["category", t("filters.categoryChip", { label: labelOf(options.categories, value.category) })],
    ["year", t("filters.yearChip", { label: value.year })],
    ["language", t("filters.languageChip", { label: languageLabel(value.language, (key) => t(`languages.${key}`)) })],
    ["fileStatus", word("fileStatus", value.fileStatus)],
    ["coverStatus", word("coverStatus", value.coverStatus)],
    ["quality", t("filters.metadataChip", { label: word("quality", value.quality) })],
    ["verification", t("filters.verificationChip", { label: word("verification", value.verification) })],
    ["featured", t("filters.featuredChip", { label: word("featuredFilter", value.featured) })],
  ];
  const applied = filters.filter(([key]) => isSet(value[key]));

  return (
    <div className="ebk-showing">
      <p role="status">{t("toolbar.showing", { count: total })}</p>
      {applied.length > 0 && (
        <ul aria-label={t("filters.activeFilters")}>
          {applied.map(([key, label]) => (
            <li key={key}>
              <Link href={withUpdatedParams(searchParams, { [key]: null })} scroll={false} className="adm-link">
                {label}
                <X aria-hidden="true" />
                <span className="sr-only">{t("filters.removeFilter")}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(applied.length > 0 || searchParams.get("q")) && (
        <Link href={EBOOKS_BASE_PATH} scroll={false} className="adm-link ebk-clear">
          {t("filters.clearFilters")}
        </Link>
      )}
    </div>
  );
}
