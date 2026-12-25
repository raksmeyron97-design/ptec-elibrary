"use client";

import { useTranslations } from "next-intl";
import { scoreMetadataQuality, type MetadataQualityInput } from "@/lib/admin/thesis-metadata-quality";

/** What a thesis record lacks, by name: the file first, because without it there is nothing to read. */
export function useMissingFields() {
  const t = useTranslations("adminTheses.fields");
  return (thesis: MetadataQualityInput) =>
    scoreMetadataQuality(thesis)
      .missing.sort((a, b) => Number(b.key === "pdf") - Number(a.key === "pdf"))
      .map((field) => (t.has(field.key) ? t(field.key) : field.label));
}
