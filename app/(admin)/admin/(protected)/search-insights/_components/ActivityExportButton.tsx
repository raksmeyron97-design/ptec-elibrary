"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Download, Loader2 } from "lucide-react";
import { exportSearchActivity, type ExportSearchActivityInput } from "@/app/actions/search-insights";

/**
 * Server-generated CSV of the detailed search log, scoped to the same
 * filters currently on screen. Mirrors the export pattern in
 * `logs/_components/SecurityLogsClient.tsx`: the server builds the CSV
 * (`buildCsv()`, formula-injection-safe + UTF-8 BOM for Khmer), the browser
 * only turns the string into a downloadable Blob.
 */
export default function ActivityExportButton({ filters }: { filters: ExportSearchActivityInput }) {
  const t = useTranslations("adminSearchInsights.activity");
  const [state, setState] = useState<"idle" | "busy" | "done" | "empty" | "error">("idle");
  const [pending, startTransition] = useTransition();

  const run = () => {
    setState("busy");
    startTransition(async () => {
      try {
        const result = await exportSearchActivity(filters);
        if (!result.ok) {
          setState(result.error === "empty" ? "empty" : "error");
          return;
        }
        const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = result.filename;
        a.click();
        URL.revokeObjectURL(url);
        setState("done");
        setTimeout(() => setState("idle"), 2500);
      } catch {
        setState("error");
      }
    });
  };

  const busy = state === "busy" || pending;
  return (
    <>
      <button type="button" className="adm-link" onClick={run} disabled={busy}>
        {busy ? <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
        {busy ? t("exporting") : t("exportCsv")}
      </button>
      <span role="status" aria-live="polite">
        {state === "done" && <span className="text-success-text">{t("exportDone")}</span>}
        {state === "empty" && <span className="text-warning-text">{t("exportEmpty")}</span>}
        {state === "error" && <span className="text-danger-text">{t("exportError")}</span>}
      </span>
    </>
  );
}
