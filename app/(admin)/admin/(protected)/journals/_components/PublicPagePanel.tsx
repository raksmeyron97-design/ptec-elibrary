"use client";

import { AlertTriangle, Check } from "lucide-react";
import { useTranslations } from "next-intl";

import type { JournalReadiness, ReadinessCheckId } from "@/lib/journals/readiness";
import { LINK, MUTED, PANEL, SECTION_TITLE } from "./styles";

/**
 * What the public page lacks, recomputed from the form as the librarian types
 * (lib/journals/readiness.ts; the list's "Public page" column reads the same
 * function). Readers never see that a fact is missing, so each one is named
 * here and takes the librarian to its field.
 */
export default function PublicPagePanel({
  readiness,
  onAdd,
}: {
  readiness: JournalReadiness;
  onAdd: (id: ReadinessCheckId) => void;
}) {
  const t = useTranslations("adminJournals");
  const missing = readiness.checks.filter((c) => !c.ok);
  const present = readiness.checks.filter((c) => c.ok);
  return (
    <section aria-labelledby="journal-public-page" className={`${PANEL} p-5`}>
      <h2 id="journal-public-page" className={SECTION_TITLE}>
        {t("readinessHeading")}
      </h2>
      <p className={`mt-1.5 ${MUTED}`}>{missing.length > 0 ? t("missingIntro", { count: missing.length }) : t("missingNone")}</p>

      {missing.length > 0 && (
        <ul className="mt-2">
          {missing.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onAdd(c.id)} className={`${LINK} flex min-h-9 w-full items-center gap-2.5 py-1 text-left text-sm`}>
                <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-warning" aria-hidden="true" />
                {t(`add.${c.id}`)}
              </button>
            </li>
          ))}
        </ul>
      )}

      {readiness.invalidIssns.map((issn) => (
        <p key={issn} className="mt-2 flex items-start gap-2 text-sm leading-6 text-warning-text">
          <AlertTriangle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
          {t("invalidIssn", { issn })}
        </p>
      ))}

      {present.length > 0 && (
        <ul className="mt-3 space-y-1.5 border-t border-divider pt-3 text-sm leading-6 text-text-body">
          {present.map((c) => (
            <li key={c.id} className="flex items-start gap-2.5">
              <Check className="mt-1 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              {t(`check.${c.id}`)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
