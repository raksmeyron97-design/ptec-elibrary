"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { FileText, Plus } from "lucide-react";

import { ERROR_CLASS, Field, Switch } from "@/components/admin/kit/form";
import type { PublicationFile } from "@/lib/publications";
import { MAX_UPLOAD_BYTES } from "@/lib/uploads/state";
import CoverPicker, { type CoverValue } from "../../../journals/_components/CoverPicker";
import { Section } from "../../../journals/_components/FormParts";
import { MUTED, SECONDARY } from "../../../journals/_components/styles";
import { FileButton, PHONE_TEXT, Quiet, TextField } from "./parts";

export type FullTextMode = "pdf" | "link";
/** A supporting file that is uploaded when the article is saved. */
export type NewSiFile = { key: string; label: string; file: File };

export type FilesState = {
  fullText: FullTextMode;
  sourceUrl: string;
  pdfFile: File | null;
  allowDownload: boolean;
  downloadReason: string;
  cover: CoverValue;
  siFiles: PublicationFile[];
  newSiFiles: NewSiFile[];
};

const PDF = "application/pdf";
const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/** How readers get the full text, the cover and the supporting files. */
export default function FilesTab({
  value,
  onChange,
  hasStoredPdf,
  mayShare,
  issues,
}: {
  value: FilesState;
  onChange: (change: Partial<FilesState>) => void;
  hasStoredPdf: boolean;
  /** False when the licence keeps the PDF from being downloaded, whatever the switch says. */
  mayShare: boolean;
  issues: Record<string, string>;
}) {
  const t = useTranslations("adminArticles.form.files");
  const tm = useTranslations("adminArticles.form.media");
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [siError, setSiError] = useState<string | null>(null);
  const { fullText, sourceUrl, pdfFile, allowDownload, downloadReason, cover, siFiles, newSiFiles } = value;

  /** Why a file cannot be used, or null. */
  function problemOf(file: File): string | null {
    if (file.type !== PDF) return t("notPdf", { name: file.name });
    if (file.size > MAX_UPLOAD_BYTES) return t("tooBig", { name: file.name, size: megabytes(file.size) });
    return null;
  }

  const option = (mode: FullTextMode, title: string, hint: string) => (
    <label className="flex cursor-pointer items-start gap-3 py-3.5 first:pt-0">
      <input
        type="radio"
        name="full_text_mode"
        value={mode}
        className="focus-field mt-1 h-[18px] w-[18px] shrink-0 cursor-pointer accent-admin-accent"
        checked={fullText === mode}
        onChange={() => onChange({ fullText: mode })}
      />
      <span>
        <span className="block text-sm font-semibold leading-6 text-text-heading [&:lang(km)]:leading-[1.75]">{title}</span>
        <span className={`block ${MUTED}`}>{hint}</span>
      </span>
    </label>
  );

  const removeButton = (name: string, onClick: () => void) => (
    <button
      type="button"
      className="focus-field min-h-11 shrink-0 cursor-pointer rounded-sm text-sm font-medium text-danger underline-offset-2 hover:underline"
      aria-label={t("removeFile", { name })}
      onClick={onClick}
    >
      {tm("remove")}
    </button>
  );

  return (
    <Quiet className="divide-y divide-divider">
      <Section title={t("fullText")} hint={t("fullTextHint")}>
        <fieldset id="pf-field-pdf" tabIndex={-1} className="outline-none" aria-describedby={issues.pdf ? "pf-field-pdf-error" : undefined}>
          <legend className="sr-only">{t("fullText")}</legend>
          <div className="divide-y divide-divider">
            {option("pdf", t("pdf"), t("pdfHint"))}
            {option("link", t("link"), t("linkHint"))}
          </div>
          {issues.pdf && (
            <p id="pf-field-pdf-error" role="alert" className={ERROR_CLASS}>
              {issues.pdf}
            </p>
          )}
        </fieldset>

        {fullText === "link" ? (
          <TextField
            id="pf-field-source_url"
            label={t("sourceUrl")}
            type="url"
            placeholder="https://"
            hint={hasStoredPdf ? t("pdfStops") : t("sourceUrlHint")}
            value={sourceUrl}
            onChange={(v) => onChange({ sourceUrl: v })}
          />
        ) : (
          <>
            <div className="rounded-lg border border-divider px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <FileText className="h-5 w-5 shrink-0 text-text-muted" aria-hidden="true" />
                <div className="min-w-0 flex-1 basis-44">
                  <p className="text-sm font-semibold leading-6 text-text-heading [&:lang(km)]:leading-[1.75]">
                    {pdfFile || hasStoredPdf ? t("attached") : t("noPdf")}
                  </p>
                  <p id="pdf-hint" className={`break-words ${MUTED}`}>
                    {pdfFile ? t("onSave", { name: pdfFile.name, size: megabytes(pdfFile.size) }) : hasStoredPdf ? "PDF" : t("noPdfHint")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {pdfFile && (
                    <button type="button" className={SECONDARY} onClick={() => onChange({ pdfFile: null })}>
                      {hasStoredPdf ? t("keepOld") : tm("remove")}
                    </button>
                  )}
                  <FileButton
                    id="article-pdf"
                    accept={PDF}
                    describedBy="pdf-hint"
                    onFiles={([file]) => {
                      const problem = problemOf(file);
                      setPdfError(problem);
                      if (!problem) onChange({ pdfFile: file });
                    }}
                  >
                    {pdfFile || hasStoredPdf ? t("replacePdf") : t("choosePdf")}
                  </FileButton>
                </div>
              </div>
              {pdfError && (
                <p role="alert" className={`${ERROR_CLASS} break-words`}>
                  {pdfError}
                </p>
              )}
            </div>
            <div className="border-t border-divider pt-5">
              <Switch
                variant="row"
                checked={allowDownload}
                onChange={(on) => onChange({ allowDownload: on })}
                label={t("download")}
                description={!mayShare ? t("downloadRights") : allowDownload ? t("downloadOn") : t("downloadOff")}
              />
            </div>
            {!allowDownload && (
              <TextField
                id="pf-field-download_reason"
                label={t("reason")}
                placeholder={t("reasonPlaceholder")}
                maxLength={200}
                value={downloadReason}
                onChange={(v) => onChange({ downloadReason: v })}
              />
            )}
          </>
        )}
      </Section>

      <Section title={t("cover")} hint={t("coverHint")}>
        <CoverPicker
          id="pf-field-cover"
          label={t("image")}
          value={cover}
          onChange={(next) => onChange({ cover: next })}
          avif={{ hint: t("imageTypes"), wrongType: (name) => tm("wrongType", { name }) }}
        />
      </Section>

      <Section title={t("supporting")} hint={t("supportingHint")}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          {siFiles.length + newSiFiles.length === 0 ? <p className={`py-2.5 ${MUTED}`}>{t("noSupporting")}</p> : <span />}
          <FileButton
            accept={PDF}
            multiple
            onFiles={(files) => {
              const problem = files.map(problemOf).find(Boolean) ?? null;
              setSiError(problem);
              if (!problem) {
                const added = files.map((file, i) => ({ key: `${Date.now()}-${i}`, label: file.name.replace(/\.[^.]+$/, ""), file }));
                onChange({ newSiFiles: [...newSiFiles, ...added] });
              }
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("addFile")}
          </FileButton>
        </div>
        {siError && (
          <p role="alert" className={`${ERROR_CLASS} break-words`}>
            {siError}
          </p>
        )}
        {siFiles.length + newSiFiles.length > 0 && (
          <ul className="space-y-4">
            {siFiles.map((f, i) => (
              <li key={f.id}>
                <FileName
                  n={i + 1}
                  value={f.label}
                  onChange={(label) => onChange({ siFiles: siFiles.map((x) => (x === f ? { ...x, label } : x)) })}
                  action={removeButton(f.label, () => onChange({ siFiles: siFiles.filter((x) => x !== f) }))}
                />
              </li>
            ))}
            {newSiFiles.map((f, i) => (
              <li key={f.key}>
                <FileName
                  n={siFiles.length + i + 1}
                  value={f.label}
                  hint={t("onSave", { name: f.file.name, size: megabytes(f.file.size) })}
                  onChange={(label) => onChange({ newSiFiles: newSiFiles.map((x) => (x === f ? { ...x, label } : x)) })}
                  action={removeButton(f.label, () => onChange({ newSiFiles: newSiFiles.filter((x) => x !== f) }))}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </Quiet>
  );
}

function FileName({
  n,
  value,
  hint,
  onChange,
  action,
}: {
  n: number;
  value: string;
  hint?: string;
  onChange: (value: string) => void;
  action: React.ReactNode;
}) {
  const t = useTranslations("adminArticles.form.files");
  return (
    <Field label={t("fileName", { n })} hint={hint}>
      {(p) => (
        <span className="flex items-center gap-4">
          <input
            {...p}
            className={`${p.className} ${PHONE_TEXT} min-w-0 flex-1`}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
          {action}
        </span>
      )}
    </Field>
  );
}
