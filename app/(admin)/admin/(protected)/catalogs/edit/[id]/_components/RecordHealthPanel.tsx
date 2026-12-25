"use client";
// Record health for the catalogue editor's side panel: what the SAVED record
// is missing and what each gap costs a reader. The checks are
// assessCatalogRecordHealth()'s; this component only words them.

import { useTranslations } from "next-intl";
import { AlertCircle, Check, Info } from "lucide-react";
import { ContextPanel } from "@/components/admin/kit/form";
import type { RecordHealthCheck } from "@/lib/catalogs/record-health";

const MESSAGE: Record<RecordHealthCheck["id"], { ok: string; bad: string }> = {
  copies: { ok: "copiesOk", bad: "copiesBad" },
  "call-number": { ok: "callNumberOk", bad: "callNumberBad" },
  subject: { ok: "subjectOk", bad: "subjectBad" },
  isbn: { ok: "isbnOk", bad: "isbnBad" },
  publication: { ok: "publicationOk", bad: "publicationBad" },
  cover: { ok: "coverOk", bad: "coverBad" },
};

function messageKey(check: RecordHealthCheck): string {
  return check.ok ? MESSAGE[check.id].ok : MESSAGE[check.id].bad;
}

export default function RecordHealthPanel({ checks }: { checks: RecordHealthCheck[] }) {
  const t = useTranslations("adminCatalog.edit.health");
  const gaps = checks.filter((c) => !c.ok && c.tier === "action").length;
  // Failing checks first, the ones readers feel before the nice-to-haves.
  const ordered = [...checks].sort(
    (a, b) => Number(a.ok) - Number(b.ok) || Number(a.tier === "info") - Number(b.tier === "info"),
  );

  return (
    <ContextPanel title={t("title")} hint={t("hint")}>
      <p className={gaps ? "ccf-wait" : "ccf-ok"}>
        {gaps ? t("summaryAction", { count: gaps }) : t("summaryOk")}
      </p>
      <ul className="ccf-checks">
        {ordered.map((c) => {
          const Icon = c.ok ? Check : c.tier === "action" ? AlertCircle : Info;
          return (
            <li key={c.id} data-tone={c.ok ? "ok" : c.tier === "action" ? "wait" : "info"}>
              <Icon aria-hidden="true" />
              <span>
                {/* The icon is decorative; the words carry the verdict. */}
                {!c.ok && <span className="sr-only">{c.tier === "action" ? t("tierAction") : t("tierInfo")}: </span>}
                {t(messageKey(c))}
              </span>
            </li>
          );
        })}
      </ul>
    </ContextPanel>
  );
}
