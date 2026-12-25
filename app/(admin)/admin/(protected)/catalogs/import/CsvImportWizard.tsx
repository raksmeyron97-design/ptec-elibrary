"use client";
// Four-step CSV import wizard: Upload → Map columns → Validate → Import.
//
// Architecture (see wizard-state.ts for the state machine):
//   • parsing + preview validation run in the browser for instant feedback;
//   • one bulk server call checks duplicates against the live catalog;
//   • the import itself is client-driven batches of raw rows — the server
//     re-validates every value, so nothing here is trusted for writes;
//   • progress is real (per completed batch), never simulated.

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
// Admin routes are outside the locale scheme — use plain next/navigation here.
import { useRouter } from "next/navigation";
import type { ImportRowResult } from "@/lib/catalog-import";
import {
  wizardReducer,
  INITIAL_STATE,
  PHASE_STEP,
  deriveImportSet,
  countBatchResults,
  sha256Hex,
  type ImportSet,
} from "./wizard-state";
import {
  getCatalogImportContext,
  checkCatalogDuplicates,
  startCatalogImport,
  runCatalogImportBatch,
  finishCatalogImport,
} from "../import-actions";
import {
  validateRow,
  markInFileDuplicates,
  refreshRowStatus,
  applyMappings,
  missingRequiredFields,
  titleAuthorKey,
  type ValidatedRow,
} from "@/lib/catalog-import";
import { useLocale, useTranslations } from "next-intl";
import { Upload } from "lucide-react";
import { ConfirmDialog } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import CatalogDialog from "../_components/CatalogDialog";
import StepUpload from "./StepUpload";
import StepMapping from "./StepMapping";
import StepValidate from "./StepValidate";
import StepImport from "./StepImport";

const noChange = () => () => {};

const STEP_KEYS = ["upload", "mapping", "validate", "import"] as const;

export default function CsvImportWizard() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, dispatch] = useReducer(wizardReducer, INITIAL_STATE);
  const t = useTranslations("adminCatalog.import.wizard");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const cancelRef = useRef(false);
  const importRunningRef = useRef(false);

  const step = PHASE_STEP[state.phase];

  // The import set (groups, batches, confirmation counts) is derived from the
  // validated rows + current options — never cached across option changes.
  const importSet: ImportSet | null = useMemo(
    () => (state.phase === "preview" || state.phase === "importing" || state.phase === "done"
      ? deriveImportSet(state.rows, state.options)
      : null),
    [state.phase, state.rows, state.options],
  );

  // ── Open / close ─────────────────────────────────────────────────────────────

  const hasWorkInProgress =
    state.parsed !== null && state.phase !== "done" && state.phase !== "importing";

  // Never dismiss a running import (or a half-built setup) silently.
  const [closeConfirm, setCloseConfirm] = useState<null | "importing" | "discard">(null);
  // Kept while the question fades, so its text does not change on the way out.
  const [asked, setAsked] = useState<"importing" | "discard">("discard");

  const actuallyClose = useCallback(() => {
    // The state is cleared on the next opening: clearing it here would show
    // the first step again while the dialog fades.
    setOpen(false);
  }, []);

  const requestClose = useCallback(() => {
    if (state.phase === "importing" || hasWorkInProgress) {
      const question = state.phase === "importing" ? "importing" : "discard";
      setAsked(question);
      setCloseConfirm(question);
      return;
    }
    actuallyClose();
  }, [state.phase, hasWorkInProgress, actuallyClose]);

  // Guard against tab close while importing.
  useEffect(() => {
    if (state.phase !== "importing") return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [state.phase]);

  // ── Step 2 → 3: validate everything ─────────────────────────────────────────

  const runValidation = useCallback(async () => {
    if (!state.parsed) return;
    dispatch({ type: "VALIDATING" });
    try {
      // Reference values (existing categories/departments) — cached per open.
      const refs = state.refs ?? (await getCatalogImportContext());

      const mappings = state.mappings;
      const validated: ValidatedRow[] = state.parsed.rows.map((row, i) =>
        validateRow(applyMappings(row, mappings), i + 2, refs),
      );
      const marked = markInFileDuplicates(validated);

      // One bulk duplicate check against the live catalog.
      const dupes = await checkCatalogDuplicates({
        isbns: [...new Set(marked.map((r) => r.normalized.isbn).filter(Boolean) as string[])],
        titleAuthors: [...new Set(marked.map((r) => titleAuthorKey(r.normalized.title, r.normalized.author)))],
        barcodes: [...new Set(marked.map((r) => r.normalized.barcode).filter(Boolean) as string[])],
        accessions: [...new Set(marked.map((r) => r.normalized.accession_number).filter(Boolean) as string[])],
      });
      const usedBarcodes = new Set(dupes.usedBarcodes);
      const usedAccessions = new Set(dupes.usedAccessions);

      const withDupes = marked.map((r) => {
        const issues = [...r.issues];
        if (r.normalized.barcode && usedBarcodes.has(r.normalized.barcode)) {
          issues.push({
            code: "DUPLICATE_BARCODE", severity: "error", field: "barcode",
            message: `Barcode "${r.normalized.barcode}" is already assigned to a copy in the library and cannot be reused.`,
          });
        }
        if (r.normalized.accession_number && usedAccessions.has(r.normalized.accession_number)) {
          issues.push({
            code: "DUPLICATE_ACCESSION", severity: "error", field: "accession_number",
            message: `Accession number "${r.normalized.accession_number}" is already in use.`,
          });
        }
        const isbnHit = r.normalized.isbn ? dupes.byIsbn[r.normalized.isbn] : undefined;
        const taHit = dupes.byTitleAuthor[titleAuthorKey(r.normalized.title, r.normalized.author)];
        const duplicateMatch = isbnHit ?? taHit;
        if (duplicateMatch) {
          issues.push({
            code: duplicateMatch.matchedBy === "isbn" ? "DUPLICATE_ISBN" : "DUPLICATE_TITLE_AUTHOR",
            severity: "warning",
            message: duplicateMatch.matchedBy === "isbn"
              ? `ISBN already belongs to “${duplicateMatch.existingTitle}” in the catalog.`
              : `“${duplicateMatch.existingTitle}” already exists with this title and author.`,
          });
        }
        return refreshRowStatus({ ...r, issues, duplicateMatch });
      });

      const set = deriveImportSet(withDupes, state.options);
      dispatch({ type: "VALIDATED", rows: withDupes, groups: set.groups, summary: set.summary, refs });
    } catch (e) {
      dispatch({
        type: "VALIDATION_FAILED",
        error: e instanceof Error && locale === "en" ? e.message : t("validationFailed"),
      });
    }
  }, [state.parsed, state.mappings, state.refs, state.options, locale, t]);

  // ── Step 3 → 4: run the import ───────────────────────────────────────────────

  const runImport = useCallback(async (force = false) => {
    if (!state.parsed || !importSet || importRunningRef.current) return;
    const { batches } = importSet;
    const totalRows = batches.reduce((n, b) => n + b.reduce((m, g) => m + g.rowNumbers.length, 0), 0);
    if (totalRows === 0) return;

    importRunningRef.current = true;
    cancelRef.current = false;
    const startedAt = Date.now();

    try {
      const sourceHash = await sha256Hex(state.parsed.text);
      const start = await startCatalogImport({
        fileName: state.fileName,
        sourceType: state.sourceType,
        sourceHash,
        totalRows,
        options: state.options,
        force,
      });
      if (!start.ok) {
        dispatch({ type: "START_FAILED", error: start.code === "DUPLICATE_SUBMISSION" ? t("sameFile") : start.error, duplicateSubmission: start.code === "DUPLICATE_SUBMISSION" });
        return;
      }

      dispatch({ type: "IMPORT_STARTED", importId: start.importId, totalBatches: batches.length, totalRows });

      const rowByNumber = new Map(state.rows.map((r) => [r.rowNumber, r]));
      const counts = { created: 0, updated: 0, copiesCreated: 0, skippedDuplicates: 0, failed: 0, excluded: 0 };
      let hadBatchFailure = false;

      for (const batch of batches) {
        if (cancelRef.current) break;
        const rowsPayload = batch.flatMap((g) =>
          g.rowNumbers.map((rn) => ({ rowNumber: rn, original: rowByNumber.get(rn)?.original ?? {} })),
        );
        try {
          const res = await runCatalogImportBatch({
            importId: start.importId,
            rows: rowsPayload,
            options: state.options,
          });
          const results: ImportRowResult[] = res.results;
          const c = countBatchResults(results);
          counts.created += c.created;
          counts.updated += c.updated;
          counts.skippedDuplicates += c.skippedDuplicates;
          counts.failed += c.failed;
          counts.excluded += c.excluded;
          counts.copiesCreated += c.copiesCreated;
          dispatch({ type: "BATCH_DONE", results, processedRows: rowsPayload.length });
          if (!res.ok) {
            hadBatchFailure = true;
            break;
          }
        } catch (e) {
          // A failed batch is reported honestly: its rows are marked failed and
          // the import stops. Nothing is retried automatically — a retry could
          // double-import a partially applied batch.
          hadBatchFailure = true;
          const message = e instanceof Error ? e.message : "The server did not respond.";
          const failed: ImportRowResult[] = rowsPayload.map((r) => ({
            rowNumber: r.rowNumber, status: "failed", message: `Batch failed: ${message}`,
          }));
          counts.failed += failed.length;
          dispatch({ type: "BATCH_DONE", results: failed, processedRows: rowsPayload.length });
          break;
        }
      }

      const finalStatus = cancelRef.current ? "cancelled" : hadBatchFailure ? "failed" : "completed";
      try {
        await finishCatalogImport({
          importId: start.importId,
          status: finalStatus,
          counts,
          durationMs: Date.now() - startedAt,
        });
      } catch {
        // Finalization is bookkeeping — the imported data is already in place.
      }
      dispatch({
        type: "IMPORT_FINISHED",
        finalStatus,
        errorMessage: hadBatchFailure ? t("batchFailed") : undefined,
      });
    } finally {
      importRunningRef.current = false;
    }
  }, [state.parsed, state.fileName, state.sourceType, state.options, state.rows, importSet, t]);

  // ── Footer actions per phase ─────────────────────────────────────────────────

  const missingRequired = missingRequiredFields(state.mappings);

  const handleCancelImport = useCallback(() => {
    cancelRef.current = true;
    dispatch({ type: "REQUEST_CANCEL" });
  }, []);

  const handleDone = useCallback(() => {
    setOpen(false);
    router.refresh();
  }, [router]);

  function footer() {
    const backBtn = (onClick: () => void, label = t("back")) => (
      <button type="button" onClick={onClick} className="adm-link">{label}</button>
    );
    const primaryBtn = (onClick: () => void, label: string, disabled = false) => (
      <button type="button" onClick={onClick} disabled={disabled} className="adm-btn adm-btn--main">{label}</button>
    );

    switch (state.phase) {
      case "upload":
      case "parse_failed":
        return (
          <>
            {backBtn(requestClose, t("cancel"))}
            {primaryBtn(() => dispatch({ type: "GO_TO_MAPPING" }), t("continue"), !state.parsed)}
          </>
        );
      case "mapping":
        return (
          <>
            {backBtn(() => dispatch({ type: "BACK_TO_UPLOAD" }))}
            {primaryBtn(() => void runValidation(), t("validateRows"), missingRequired.length > 0)}
          </>
        );
      case "validating":
        return (
          <>
            {backBtn(() => dispatch({ type: "BACK_TO_MAPPING" }))}
            {primaryBtn(() => {}, t("validating"), true)}
          </>
        );
      case "preview": {
        const n = importSet ? importSet.toCreate + importSet.toUpdate : 0;
        // The server refused this file as a repeat within its window and its
        // message tells the librarian to choose "Import again anyway" — so that
        // choice has to exist. Without it a failed import could not be retried
        // for 15 minutes. The duplicate check still runs on every batch.
        if (state.duplicateSubmission) {
          return (
            <>
              {backBtn(() => dispatch({ type: "BACK_TO_MAPPING" }))}
              {primaryBtn(() => void runImport(true), t("importAgainAnyway"), n === 0)}
            </>
          );
        }
        return (
          <>
            {backBtn(() => dispatch({ type: "BACK_TO_MAPPING" }))}
            {primaryBtn(
              () => void runImport(false),
              importSet && importSet.toUpdate > 0
                ? t("importNewUpdate", { create: nf.format(importSet.toCreate), update: nf.format(importSet.toUpdate) })
                : t("importBooks", { count: importSet?.toCreate ?? 0 }),
              n === 0,
            )}
          </>
        );
      }
      case "importing":
        return (
          <button type="button" onClick={handleCancelImport} disabled={state.progress.cancelRequested} className="adm-link cat-menu-bad">
            {state.progress.cancelRequested ? t("finishingBatch") : t("cancelImport")}
          </button>
        );
      case "done":
        return (
          <>
            {backBtn(() => dispatch({ type: "RESET" }), t("another"))}
            {primaryBtn(handleDone, t("done"))}
          </>
        );
    }
  }

  // The button sits in the page's band, which has its own colours and its own
  // layer; the popup belongs over the whole page.
  const mounted = useSyncExternalStore(noChange, () => true, () => false);

  const steps = (
    <ol className="cat-wizard-steps" aria-label={t("stepsAria")}>
      {STEP_KEYS.map((label, i) => (
        <li key={label} aria-current={i + 1 === step ? "step" : undefined} data-done={i + 1 < step || undefined}>
          {nf.format(i + 1)}. {t(`steps.${label}`)}
        </li>
      ))}
    </ol>
  );

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          dispatch({ type: "RESET" });
          setOpen(true);
        }}
        className="adm-btn border-divider"
      >
        <Upload aria-hidden="true" />
        {t("importCsv")}
      </button>

      {mounted &&
        createPortal(
          <div className="adm-page cat-portal" lang={locale}>
            <CatalogDialog open={open} onClose={requestClose} size="lg" title={t("dialogTitle")} note={steps} foot={footer()}>
              <div key={step} className="cat-wizard">
                {(state.phase === "upload" || state.phase === "parse_failed") && <StepUpload state={state} dispatch={dispatch} />}
                {state.phase === "mapping" && <StepMapping state={state} dispatch={dispatch} />}
                {(state.phase === "validating" || state.phase === "preview") && (
                  <StepValidate state={state} dispatch={dispatch} importSet={importSet} />
                )}
                {(state.phase === "importing" || state.phase === "done") && <StepImport state={state} importSet={importSet} />}
              </div>
            </CatalogDialog>
            <ConfirmDialog
              open={closeConfirm !== null}
              title={t(`leave.${asked}.title`)}
              description={t(`leave.${asked}.body`)}
              confirmLabel={t(`leave.${asked}.confirm`)}
              onCancel={() => setCloseConfirm(null)}
              onConfirm={() => {
                setCloseConfirm(null);
                // The import loop ends the run; the dialog stays open for the summary.
                if (closeConfirm === "importing") handleCancelImport();
                else actuallyClose();
              }}
            />
          </div>,
          document.querySelector(".admin-ui") ?? document.body,
        )}
    </>
  );
}
