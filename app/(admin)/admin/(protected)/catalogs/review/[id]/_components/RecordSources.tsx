"use client";

import { useTranslations } from "next-intl";
import type { ProvenanceView } from "@/lib/catalogs/provenance";

export type SourceView = ProvenanceView & { byName: string | null };

/**
 * Where the values came from: source, who accepted it, and whether it changed
 * since. As SAVED: an unsaved fetch is not a source yet.
 */
export default function RecordSources({ views, day }: { views: SourceView[] | null; day: (iso: string | null) => string }) {
  const t = useTranslations("adminCatalog.review");
  return (
    <div className="cat-side-part">
      <h3>{t("provenanceHeading")}</h3>
      {views === null ? (
        <p>{t("provenanceUnavailable")}</p>
      ) : (
        <dl className="cat-side-facts">
          {views.map((v) => (
            <div key={v.field}>
              <dt>{t(`provenanceField.${v.field}`)}</dt>
              <dd>
                {t(`provenanceSource.${v.source}`)}
                {v.host && `, ${v.host}`}
                <span className={v.state === "changed" ? "cat-side-wait" : undefined}>
                  {v.state === "changed"
                    ? t("provenanceChanged", { source: t(`provenanceSource.${v.previousSource ?? "librarian"}`) })
                    : v.state === "accepted"
                      ? t("provenanceAccepted", { name: v.byName ?? t("someoneElse"), date: day(v.at ?? null) })
                      : t(`provenanceState.${v.state}`)}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
