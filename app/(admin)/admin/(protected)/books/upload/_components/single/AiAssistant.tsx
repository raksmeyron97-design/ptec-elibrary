"use client";

import { useTranslations } from "next-intl";
import { Sparkles } from "lucide-react";
import { ButtonBusy } from "@/components/admin/kit/form";

/** Fields the AI extractor can fill. Tracked so the form can tell the librarian
 *  which values it drafted — an unattributed value is one nobody reviews. */
export type AiField = "title" | "author" | "year" | "language" | "summary" | "pages";

/** Drafts the metadata from the chosen PDF. Only offered once there is a file
 *  to read, and never presented as authoritative — the librarian reviews. */
export default function AiAssistant({
  loading,
  busy,
  filled,
  error,
  onRun,
}: {
  loading: boolean;
  busy: boolean;
  filled: AiField[];
  error: string | null;
  onRun: () => void;
}) {
  const t = useTranslations("adminUpload.single");
  return (
    <div className="bkf-ai">
      <div>
        <p className="adm-title">{t("ai.title")}</p>
        <p className="adm-meta">{t("autoFillHint")}</p>
      </div>
      <button type="button" onClick={onRun} disabled={busy || loading} className="adm-link font-bold">
        {loading ? (
          <ButtonBusy label={t("readingPdf")} />
        ) : (
          <>
            <Sparkles aria-hidden="true" />
            {t("ai.action")}
          </>
        )}
      </button>
      {filled.length > 0 && (
        <div role="status" className="bkf-ai-done af-note af-note--ok">
          <p>
            <b>{t("ai.draftedTitle")}:</b>{" "}
            {filled.map((field) => t(`field.${field}` as "field.title")).join(", ")}
          </p>
          <p className="adm-meta">{t("ai.reviewNotice")}</p>
        </div>
      )}
      {error && (
        <p role="alert" className="bkf-ai-done af-note af-note--bad">
          {error}
        </p>
      )}
    </div>
  );
}
