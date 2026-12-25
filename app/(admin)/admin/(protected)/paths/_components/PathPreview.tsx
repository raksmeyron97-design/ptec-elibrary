"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { adminGetPathDetail, type AdminPathRow, type LearningPathDetail } from "@/app/actions/learning-paths";
import Popup from "@/components/admin/content/Popup";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/admin/kit/form";
import { inLocale } from "@/lib/i18n/script";
import StepCover from "./StepCover";
import { usePathWords } from "./usePathWords";

/** A path opened from the list: what it is, and every module with its books. */
export default function PathPreview({ row, open, canEdit, onClose }: { row: AdminPathRow | null; open: boolean; canEdit: boolean; onClose: () => void }) {
  const t = useTranslations("adminPaths");
  const locale = useLocale();
  const words = usePathWords();
  const [detail, setDetail] = useState<LearningPathDetail | null>(null);
  const id = open ? row?.id : undefined;

  useEffect(() => {
    if (!id) return;
    let live = true;
    adminGetPathDetail(id).then((data) => { if (live) setDetail(data); }).catch(() => {});
    return () => { live = false; };
  }, [id]);

  const shown = detail && detail.id === row?.id ? detail : null;

  return (
    <Popup
      open={open}
      onClose={onClose}
      title={t("preview.title")}
      size="l"
      foot={
        row && (canEdit || row.status === "published") ? (
          <>
            {row.status === "published" && (
              <Link href={`/paths/${row.slug}`} target="_blank" className={BTN_SECONDARY}>
                {t("viewPublic")}
              </Link>
            )}
            {canEdit && (
              <Link href={`/admin/paths/edit/${row.id}`} className={BTN_PRIMARY}>
                {t("actions.edit")}
              </Link>
            )}
          </>
        ) : undefined
      }
    >
      {row && (
        <article className="ct-path">
          <div>
            {row.cover_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={row.cover_url} alt="" className="ct-path-cover" />
            )}
            <h3 dir="auto">{row.title}</h3>
            {row.title_km && <p className="ct-soft" lang="km">{row.title_km}</p>}
            {row.description && <p className="mt-2" dir="auto">{row.description}</p>}
            <dl className="ct-facts mt-4">
              <dt>{t("columns.audience")}</dt>
              <dd>{inLocale(row.audience, locale) ?? "–"}</dd>
              <dt>{t("preview.level")}</dt>
              <dd>{[row.difficulty && t(`difficultyOpt.${row.difficulty}`), row.language && t(`language.${row.language}`)].filter(Boolean).join(", ") || "–"}</dd>
              <dt>{t("columns.duration")}</dt>
              <dd>{words.time(row.durationMinutes) ?? "–"}</dd>
            </dl>
          </div>
          <div>
            <p className="adm-meta">{words.shape(row.moduleCount, row.stepCount)}</p>
            {!shown ? (
              <div className="skeleton mt-3 h-48 rounded" aria-hidden="true" />
            ) : (
              <ol className="ct-path-modules">
                {shown.modules.map((module, i) => (
                  <li key={module.id}>
                    <h4>
                      <span className="ct-gold">{i + 1}</span> {(locale === "km" && module.title_km) || module.title}
                    </h4>
                    <ul>
                      {module.steps.map((step) => (
                        <li key={step.id} className="ct-step">
                          <StepCover url={step.coverUrl} type={step.resource_type} />
                          <div>
                            <p className="adm-title" dir="auto">{step.resource_title ?? step.external_url}</p>
                            <p className="adm-meta">
                              {[t(`builder.resourceTypeLabel.${step.resource_type}`), words.time(step.est_minutes), !step.is_required && t("builder.optional")].filter(Boolean).join(" · ")}
                            </p>
                            {step.missing && <p className="ct-warn">{t("builder.unavailable")}</p>}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </article>
      )}
    </Popup>
  );
}
