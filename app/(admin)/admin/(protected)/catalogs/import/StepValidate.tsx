"use client";
// Step 3 — what the check found, the rows, the choices, and what will happen.
// Nothing has been written yet when this step renders. The table shows 50 rows
// at a time, never thousands, and every row opens to show its details.

import { useMemo, useState, type Dispatch } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { SearchField } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { buildFailedRowsCsv } from "@/lib/catalog-import";
import ImportChoices from "./ImportChoices";
import PreviewRow, { type RowState } from "./PreviewRow";
import { downloadTextFile, type ImportSet, type WizardAction, type WizardState } from "./wizard-state";

const PAGE_SIZE = 50;

export default function StepValidate({
  state,
  dispatch,
  importSet,
}: {
  state: WizardState;
  dispatch: Dispatch<WizardAction>;
  importSet: ImportSet | null;
}) {
  const t = useTranslations("adminCatalog.import.validate");
  const nf = numberFormat(useLocale());
  const [filter, setFilter] = useState<"all" | RowState>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<number | null>(null);

  const rows = importSet?.rows ?? state.rows;
  const summary = importSet?.summary ?? state.summary;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== "all" && (r.skipped ? "skipped" : r.status) !== filter) return false;
      const n = r.normalized;
      return (
        !q ||
        String(r.rowNumber) === q ||
        [n.title, n.author, n.isbn, n.barcode].some((v) => (v ?? "").toLowerCase().includes(q))
      );
    });
  }, [rows, filter, search]);

  if (state.phase === "validating") {
    return (
      <div className="cat-wait-lines" role="status">
        <p>{t("validating")}</p>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="skeleton" aria-hidden="true" />
        ))}
      </div>
    );
  }
  if (!summary || !importSet) return null;

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const kinds: { key: "all" | RowState; label: string; value: number }[] = [
    { key: "all", label: t("totalRows"), value: summary.total },
    { key: "ready", label: t("statusLabel.ready"), value: summary.ready },
    { key: "warning", label: t("warnings"), value: summary.warnings },
    { key: "error", label: t("errors"), value: summary.errors },
    { key: "duplicate", label: t("duplicates"), value: summary.duplicates },
    { key: "skipped", label: t("statusLabel.skipped"), value: summary.skipped },
  ];

  return (
    <>
      <Outcome state={state} importSet={importSet} />

      <div className="cat-attention cat-attention--kinds" role="group" aria-label={t("summaryAria")}>
        {kinds
          .filter((k) => k.key === "all" || k.value > 0 || k.key === filter)
          .map((k) => (
            <button key={k.key} type="button" aria-pressed={filter === k.key} onClick={() => { setFilter(k.key); setPage(1); }}>
              {k.label} <b>{nf.format(k.value)}</b>
            </button>
          ))}
      </div>

      <div className="cat-tools cat-tools--cards">
        <SearchField value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder={t("searchPlaceholder")} />
      </div>
      <p className="cat-count">
        <span role="status">{t("rowsShown", { count: filtered.length, n: nf.format(filtered.length) })}</span>
        {summary.errors > 0 && (
          <button
            type="button"
            className="adm-link"
            onClick={() => downloadTextFile(`ptec-book-import-errors-${new Date().toISOString().slice(0, 10)}.csv`, buildFailedRowsCsv(rows, new Map()), false)}
          >
            <Download aria-hidden="true" />
            {t("downloadErrors")}
          </button>
        )}
      </p>

      {pageRows.length === 0 ? (
        <p className="cat-none">{t("noRowsMatch")}</p>
      ) : (
        <table className="adm-table cat-preview">
          <caption className="sr-only">{t("previewCaption")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("col.row")}</th>
              <th scope="col">{t("col.titleAuthor")}</th>
              <th scope="col">{t("col.result")}</th>
              <th scope="col">
                <span className="sr-only">{t("details")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((r) => (
              <PreviewRow
                key={r.rowNumber}
                row={r}
                open={expanded === r.rowNumber}
                onToggle={() => setExpanded(expanded === r.rowNumber ? null : r.rowNumber)}
                onSkipToggle={() => dispatch({ type: "TOGGLE_ROW_SKIP", rowNumber: r.rowNumber })}
              />
            ))}
          </tbody>
        </table>
      )}
      {pageCount > 1 && (
        <nav className="cat-pager" aria-label={t("paginationAria")}>
          <button type="button" className="adm-act" aria-label={t("previousPage")} disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <span>{t("pageOf", { page: nf.format(safePage), total: nf.format(pageCount) })}</span>
          <button type="button" className="adm-act" aria-label={t("nextPage")} disabled={safePage >= pageCount} onClick={() => setPage(safePage + 1)}>
            <ChevronRight aria-hidden="true" />
          </button>
        </nav>
      )}

      <ImportChoices options={state.options} summary={summary} onChange={(options) => dispatch({ type: "SET_OPTIONS", options })} />
    </>
  );
}

/** What pressing Import will do, with the choices as they are now. */
function Outcome({ state, importSet }: { state: WizardState; importSet: ImportSet }) {
  const t = useTranslations("adminCatalog.import.validate");
  const nf = numberFormat(useLocale());
  const { summary } = importSet;
  const line = (key: "copies" | "dupes" | "invalid" | "warned" | "byHand" | "links", count: number) =>
    count > 0 && <li>{t(`outcome.${key}`, { count, n: nf.format(count) })}</li>;
  const nothing = importSet.toCreate + importSet.toUpdate === 0;
  return (
    <div className="cat-outcome" data-none={nothing || undefined} aria-live="polite">
      {nothing ? (
        <>
          <p><b>{t("nothingImportable")}</b></p>
          <p>{t("nothingHint")}</p>
        </>
      ) : (
        <>
          <p>
            <b>
              {importSet.toUpdate > 0
                ? t("outcome.both", { create: nf.format(importSet.toCreate), update: nf.format(importSet.toUpdate) })
                : t("outcome.create", { count: importSet.toCreate, n: nf.format(importSet.toCreate) })}
            </b>
          </p>
          <ul>
            {line("copies", importSet.copiesPlanned)}
            {line("dupes", importSet.toSkipDuplicates)}
            {line("invalid", summary.errors)}
            {!state.options.includeWarnings && line("warned", summary.warnings)}
            {line("byHand", summary.skipped)}
            {line("links", summary.driveLinksConverted)}
          </ul>
        </>
      )}
      {state.startError && (
        <p role="alert" className="cat-message adm-word adm-word--bad">
          {state.startError} {state.duplicateSubmission && t("againHint")}
        </p>
      )}
    </div>
  );
}
