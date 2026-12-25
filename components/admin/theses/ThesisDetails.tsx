"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { day } from "@/components/admin/content/dates";
import Popup from "@/components/admin/content/Popup";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/admin/kit/form";
import { cohortLabel } from "@/components/admin/theses/ThesesTable";
import { useMissingFields } from "@/components/admin/theses/missing-fields";
import type { ThesisListRow } from "@/lib/admin/theses-shared";
import { thesisHref } from "@/lib/theses";

/** What the row has no room for. */
export default function ThesisDetails({
  open,
  thesis,
  program,
  canEdit,
  onClose,
}: {
  open: boolean;
  thesis: ThesisListRow | null;
  program: string | null;
  canEdit: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("adminTheses.details");
  const tTable = useTranslations("adminTheses.table");
  const tAct = useTranslations("adminTheses.actions");
  const locale = useLocale();
  const missing = useMissingFields();
  if (!thesis) return null;

  const live = thesis.status === "published";
  const lacks = missing(thesis);
  const references = thesis.references?.split(/\r?\n+/).filter(Boolean).length ?? 0;
  const facts: [string, React.ReactNode][] = [
    [t("authors"), thesis.authorNames || tTable("noAuthor")],
    [t("advisor"), thesis.advisorName || tTable("noAdvisor")],
    [t("program"), [program, cohortLabel(thesis.cohort, tTable), thesis.academicYear].filter(Boolean).join(" · ") || "–"],
    [t("keywords"), thesis.keywords.length ? thesis.keywords.join(", ") : t("noKeywords")],
    [t("references"), references ? t("referenceCount", { count: references }) : t("noneYet")],
    [t("missing"), lacks.length ? <span className="ct-warn">{lacks.join(", ")}</span> : t("nothingMissing")],
    [t("checked"), thesis.verifiedAt ? day(thesis.verifiedAt, locale) : t("notChecked")],
    [t("updated"), day(thesis.updatedAt, locale)],
    [
      t("publicUrl"),
      live ? (
        <Link href={thesisHref(thesis)} target="_blank" className="underline underline-offset-2">
          {thesisHref(thesis)}
        </Link>
      ) : (
        t("notPublished")
      ),
    ],
  ];

  return (
    <Popup
      open={open}
      onClose={onClose}
      title={t("title")}
      foot={
        live || canEdit ? (
          <>
            {live && (
              <Link href={thesisHref(thesis)} target="_blank" className={BTN_SECONDARY}>
                {tAct("viewPublic")}
              </Link>
            )}
            {canEdit && (
              <Link href={`/admin/theses/edit/${thesis.id}`} className={BTN_PRIMARY}>
                {tAct("edit")}
              </Link>
            )}
          </>
        ) : undefined
      }
    >
      <h3 className="adm-title" dir="auto">{thesis.title}</h3>
      <p className="ct-abstract" dir="auto">{thesis.abstract || t("noAbstract")}</p>
      <dl className="ct-facts ct-rule">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd dir="auto">{value}</dd>
          </div>
        ))}
      </dl>
    </Popup>
  );
}
