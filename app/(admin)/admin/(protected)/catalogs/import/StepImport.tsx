"use client";
// Step 4 — real import progress (per completed server batch) and the final
// results screen with downloadable reports. Progress is never simulated:
// every number on this screen comes from server-confirmed batch results.

// Admin routes are outside the locale scheme — plain next/link is correct here.
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Download } from "lucide-react";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { buildFailedRowsCsv, buildImportReportCsv } from "@/lib/catalog-import";
import { downloadTextFile, type ImportSet, type WizardState } from "./wizard-state";

const FAILURES_SHOWN = 5;

export default function StepImport({ state, importSet }: { state: WizardState; importSet: ImportSet | null }) {
  const t = useTranslations("adminCatalog.import.progress");
  const nf = numberFormat(useLocale());
  const p = state.progress;
  const rows = importSet?.rows ?? state.rows;

  const figures = (items: [string, number][]) => (
    <dl className="cat-tally">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{nf.format(value)}</dd>
        </div>
      ))}
    </dl>
  );

  if (state.phase === "importing") {
    const share = p.totalRows > 0 ? p.processedRows / p.totalRows : 0;
    return (
      <>
        <p role="status">
          <b>{t("importing")}</b> {t("rowsProcessed", { processed: nf.format(p.processedRows), total: nf.format(p.totalRows) })}
        </p>
        <div
          className="cat-progress"
          role="progressbar"
          aria-valuenow={Math.round(share * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t("progressAria")}
        >
          <i style={{ transform: `scaleX(${share})` }} />
        </div>
        {figures([[t("created"), p.created], [t("updated"), p.updated], [t("skipped"), p.skippedDuplicates], [t("failed"), p.failed]])}
        <p className="cat-hint">{p.cancelRequested ? t("cancelling") : t("keepOpen")}</p>
      </>
    );
  }

  const status = p.finalStatus ?? "completed";
  const clean = status === "completed" && p.failed === 0;
  const today = new Date().toISOString().slice(0, 10);
  const failures = [...state.results.values()].filter((r) => r.status === "failed");

  return (
    <>
      <p role="status" className={`cat-done adm-word ${clean ? "adm-word--ok" : status === "failed" ? "adm-word--bad" : "adm-word--wait"}`}>
        {status === "completed" ? (p.failed > 0 ? t("completedWithFailures") : t("completed")) : status === "cancelled" ? t("cancelled") : t("stopped")}
      </p>
      {p.errorMessage && <p>{p.errorMessage}</p>}
      {status === "cancelled" && <p>{t("cancelledNote")}</p>}

      {figures([
        [t("booksCreated"), p.created],
        [t("booksUpdated"), p.updated],
        [t("copiesCreated"), p.copiesCreated],
        [t("duplicatesSkipped"), p.skippedDuplicates],
        [t("rowsFailed"), p.failed],
        [t("rowsExcluded"), p.excluded],
      ])}

      {p.failed > 0 && (
        <div className="cat-errors">
          <p className="adm-word adm-word--bad">{t("failedRows")}</p>
          <ul>
            {failures.slice(0, FAILURES_SHOWN).map((r) => (
              <li key={r.rowNumber}>{t("rowError", { row: r.rowNumber, message: r.message ?? t("failedShort") })}</li>
            ))}
            {p.failed > FAILURES_SHOWN && <li>{t("andMore", { count: p.failed - FAILURES_SHOWN })}</li>}
          </ul>
        </div>
      )}

      <p className="cat-count">
        <Link href="/admin/catalogs?sort=newest" className="adm-link">{t("viewImported")}</Link>
        <button
          type="button"
          className="adm-link"
          onClick={() => downloadTextFile(`ptec-book-import-report-${today}.csv`, buildImportReportCsv(rows, state.results), false)}
        >
          <Download aria-hidden="true" />
          {t("downloadReport")}
        </button>
        {p.failed > 0 && (
          <button
            type="button"
            className="adm-link"
            onClick={() => downloadTextFile(`ptec-book-import-errors-${today}.csv`, buildFailedRowsCsv(rows, state.results), false)}
          >
            <Download aria-hidden="true" />
            {t("downloadFailed")}
          </button>
        )}
      </p>
      <p className="adm-meta">{t("recordedNote")}</p>
    </>
  );
}
