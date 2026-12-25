"use client";
// Step 1 — choose the CSV source: drag-and-drop / file picker, or paste.

import { useRef, useState, type Dispatch } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Download, FileText, Upload } from "lucide-react";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import {
  CSV_TEMPLATE_BLANK,
  CSV_TEMPLATE_EXAMPLE,
  DELIMITER_LABEL,
  FIELD_DOCS,
  IMPORT_LIMITS,
  REQUIRED_FIELDS,
  formatBytes,
} from "@/lib/catalog-import";
import {
  checkCsvFile,
  downloadTextFile,
  parseCsvSource,
  type SourceProblem,
  type WizardAction,
  type WizardState,
} from "./wizard-state";

type Problem = { code: SourceProblem; n?: number };

export default function StepUpload({ state, dispatch }: { state: WizardState; dispatch: Dispatch<WizardAction> }) {
  const t = useTranslations("adminCatalog.import.upload");
  const tf = useTranslations("adminCatalog.import.fields");
  const nf = numberFormat(useLocale());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [parsing, setParsing] = useState(false);

  async function handleFile(file: File) {
    setProblem(null);
    const check = checkCsvFile(file);
    if (!check.ok) {
      setProblem(check);
      return;
    }
    setParsing(true);
    try {
      const text = await file.text(); // decoded as UTF-8
      const outcome = parseCsvSource(text);
      if (!outcome.ok) {
        setProblem(outcome);
        dispatch({ type: "CLEAR_SOURCE" });
      } else {
        dispatch({ type: "SOURCE_PARSED", parsed: outcome.parsed, fileName: file.name, fileSize: file.size, sourceType: "file" });
      }
    } finally {
      setParsing(false);
    }
  }

  function handlePasteParse(text: string) {
    // SET_PASTE_TEXT resets all downstream state; SOURCE_PARSED (dispatched in
    // the same event) then records the fresh parse. Sequential reducer
    // application makes this atomic from React's point of view.
    dispatch({ type: "SET_PASTE_TEXT", text });
    setProblem(null);
    if (!text.trim()) return;
    const outcome = parseCsvSource(text);
    if (outcome.ok) {
      dispatch({ type: "SOURCE_PARSED", parsed: outcome.parsed, fileName: null, fileSize: null, sourceType: "paste" });
    } else if (outcome.code !== "headerOnly") setProblem(outcome);
  }

  function choose(sourceType: "file" | "paste") {
    setProblem(null);
    dispatch({ type: "SET_SOURCE_TYPE", sourceType });
  }

  const parsed = state.parsed;
  const read =
    parsed &&
    t("read", {
      count: parsed.rows.length,
      rows: nf.format(parsed.rows.length),
      delimiter: DELIMITER_LABEL[parsed.delimiter] ?? parsed.delimiter,
    });

  return (
    <>
      <div className="cat-switch" role="group" aria-label={t("sourceAria")}>
        <button type="button" className="adm-tab" aria-pressed={state.sourceType === "file"} onClick={() => choose("file")}>
          {t("uploadFile")}
        </button>
        <button type="button" className="adm-tab" aria-pressed={state.sourceType === "paste"} onClick={() => choose("paste")}>
          {t("pasteCsv")}
        </button>
      </div>

      {state.sourceType === "file" ? (
        parsed && state.fileName ? (
          <div className="cat-file">
            <FileText aria-hidden="true" />
            <div>
              <b>{state.fileName}</b>
              <span className="adm-meta">
                {read}
                {state.fileSize != null && `, ${formatBytes(state.fileSize)}`}
              </span>
            </div>
            <button type="button" className="adm-link" onClick={() => fileInputRef.current?.click()}>{t("replaceFile")}</button>
            <button type="button" className="adm-link cat-menu-bad" onClick={() => dispatch({ type: "CLEAR_SOURCE" })}>{t("remove")}</button>
          </div>
        ) : (
          <button
            type="button"
            className="cat-drop"
            data-over={dragOver || undefined}
            disabled={parsing}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void handleFile(f);
            }}
          >
            <Upload aria-hidden="true" />
            <b>{parsing ? t("reading") : t("drop")}</b>
            <span>{t("limits", { mb: Math.round(IMPORT_LIMITS.maxFileBytes / (1024 * 1024)), rows: nf.format(IMPORT_LIMITS.maxRows) })}</span>
          </button>
        )
      ) : (
        <div className="cat-field">
          <label htmlFor="csv-text">{t("pasteHint")}</label>
          <textarea
            id="csv-text"
            className="cat-input cat-paste"
            value={state.pasteText}
            onChange={(e) => handlePasteParse(e.target.value)}
            spellCheck={false}
            placeholder={"title,author,isbn,year,language,category\nIntroduction to Law,John Smith,978-0-306-40615-7,2020,en,Law"}
          />
          <p className="cat-count">
            {read && <span role="status">{read}</span>}
            <button type="button" className="adm-link" onClick={() => handlePasteParse(CSV_TEMPLATE_EXAMPLE)}>{t("pasteSample")}</button>
            {state.pasteText && (
              <button type="button" className="adm-link" onClick={() => { setProblem(null); dispatch({ type: "CLEAR_SOURCE" }); }}>{t("clear")}</button>
            )}
          </p>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
          e.target.value = "";
        }}
      />

      {problem && (
        <p role="alert" className="cat-message adm-word adm-word--bad">{t(`problem.${problem.code}`, { n: nf.format(problem.n ?? 0) })}</p>
      )}

      <div className="cat-wizard-part">
        <p>{t("needed", { fields: REQUIRED_FIELDS.map((f) => tf(f)).join(", ") })}</p>
        <p className="adm-meta">{t("formatNote")}</p>
        <p className="cat-count">
          <button type="button" className="adm-link" onClick={() => downloadTextFile("ptec-book-import-template.csv", CSV_TEMPLATE_BLANK)}>
            <Download aria-hidden="true" />
            {t("blankTemplate")}
          </button>
          <button type="button" className="adm-link" onClick={() => downloadTextFile("ptec-book-import-example.csv", CSV_TEMPLATE_EXAMPLE)}>
            <Download aria-hidden="true" />
            {t("exampleCsv")}
          </button>
        </p>
        <details className="cat-docs">
          <summary>{t("viewColumns")}</summary>
          <dl>
            {FIELD_DOCS.map((d) => (
              <div key={d.field}>
                <dt>
                  <code>{d.field}</code>
                  <span>{tf(d.field)}</span>
                </dt>
                <dd>
                  {t(`rule.${d.field}`)}
                  <span className="adm-meta">{t("example", { value: d.example })}</span>
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </>
  );
}
