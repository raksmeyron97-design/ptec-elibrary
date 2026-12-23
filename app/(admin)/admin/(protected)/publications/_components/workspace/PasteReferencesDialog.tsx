"use client";

// Staged import for a pasted reference list. Parsing happens purely on the
// client and never touches saved data: every entry is reviewed (editable,
// skippable) before one confirmed import. Original text is always preserved.

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";

import { TEXTAREA_CLASS } from "@/components/admin/kit/form";
import type { PublicationReference } from "@/lib/publications";
import { createPublicationReferenceId, MAX_PUBLICATION_REFERENCES } from "@/lib/publications/citations";
import {
  detectLikelyReferenceDuplicates,
  parsePastedReferenceList,
  type ReferenceReviewCandidate,
} from "@/lib/publications/reference-metadata";
import { useFocusTrap } from "@/lib/hooks/useFocusTrap";
import { MUTED, PRIMARY, SECONDARY, SECTION_TITLE } from "../../../journals/_components/styles";
import { PHONE_TEXT, TextField } from "./parts";

interface ReviewRow {
  candidate: ReferenceReviewCandidate;
  text: string;
  include: boolean;
  duplicateOf: number | null; // 1-based existing reference number
}

export interface PasteReferencesDialogProps {
  open: boolean;
  onClose: () => void;
  existingReferences: PublicationReference[];
  onImport: (references: PublicationReference[]) => void;
}

export default function PasteReferencesDialog({
  open,
  onClose,
  existingReferences,
  onImport,
}: PasteReferencesDialogProps) {
  const t = useTranslations("adminArticles.form.text.pasteDialog");
  const tj = useTranslations("adminJournals");
  const [stage, setStage] = useState<"paste" | "review">("paste");
  const [raw, setRaw] = useState("");
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [truncated, setTruncated] = useState(false);
  const trapRef = useFocusTrap<HTMLDivElement>(open);

  // Start every dialog session clean (render-time adjustment, no effect).
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStage("paste");
      setRaw("");
      setRows([]);
      setTruncated(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const remainingCapacity = MAX_PUBLICATION_REFERENCES - existingReferences.length;

  const detect = useCallback(() => {
    const result = parsePastedReferenceList(raw);
    const duplicates = detectLikelyReferenceDuplicates(
      result.candidates,
      existingReferences,
    );
    const duplicateByCandidate = new Map<number, number>();
    for (const entry of duplicates) {
      const strongest = entry.matches[0];
      if (strongest && strongest.confidence >= 0.9) {
        duplicateByCandidate.set(entry.candidateIndex, strongest.existingIndex + 1);
      }
    }
    setRows(
      result.candidates.slice(0, Math.max(0, remainingCapacity)).map((candidate, index) => ({
        candidate,
        text: candidate.originalInput,
        include: !duplicateByCandidate.has(index),
        duplicateOf: duplicateByCandidate.get(index) ?? null,
      })),
    );
    setTruncated(result.truncated || result.candidates.length > remainingCapacity);
    setStage("review");
  }, [raw, existingReferences, remainingCapacity]);

  const patchRow = (index: number, patch: Partial<ReviewRow>) => setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const includedCount = useMemo(() => rows.filter((row) => row.include && row.text.trim()).length, [rows]);

  const importNow = useCallback(() => {
    const references = rows
      .filter((row) => row.include && row.text.trim())
      .map((row, offset) => ({
        id: createPublicationReferenceId(),
        index: existingReferences.length + offset + 1,
        text: row.text.trim(),
        ...(row.candidate.metadata.doi ? { doi: row.candidate.metadata.doi } : {}),
        ...(row.candidate.metadata.url ? { url: row.candidate.metadata.url } : {}),
        meta: row.candidate.metadata,
      }));
    if (references.length > 0) onImport(references);
    onClose();
  }, [rows, existingReferences.length, onImport, onClose]);

  if (!open) return null;

  const dialog = (
    // A portal's events still reach the form that opened it: what is typed here
    // is not a change to the article until it is added.
    <div
      className="journal-page fixed inset-0 z-[110] flex items-end justify-center bg-black/50 sm:items-center sm:p-6"
      onChange={(e) => e.stopPropagation()}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="paste-references-title"
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-xl border border-divider bg-bg-surface shadow-xl sm:rounded-xl"
      >
        <h2 id="paste-references-title" className={`border-b border-divider px-5 py-4 ${SECTION_TITLE}`}>
          {stage === "paste" ? t("title") : t("review")}
        </h2>

        {stage === "paste" ? (
          <>
            <div className="overflow-y-auto px-5 py-5">
              <TextField id="paste-references" label={t("label")} hint={t("hint", { count: remainingCapacity })} rows={9} value={raw} onChange={setRaw} />
            </div>
            <div className="flex flex-wrap justify-end gap-2.5 border-t border-divider px-5 py-4">
              <button type="button" className={SECONDARY} onClick={onClose}>
                {tj("cancel")}
              </button>
              <button type="button" className={PRIMARY} disabled={!raw.trim() || remainingCapacity <= 0} onClick={detect}>
                {t("review")}
              </button>
            </div>
          </>
        ) : (
          <>
            <p role="status" className={`border-b border-divider px-5 py-3 ${MUTED}`}>
              {t("found", { count: rows.length })}
              {truncated && <span className="text-warning-text"> {t("truncated")}</span>}
            </p>
            <ol className="min-h-0 flex-1 divide-y divide-divider overflow-y-auto px-5">
              {rows.map((row, index) => (
                <li key={index} className="py-4">
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium text-text-heading">
                    <input
                      type="checkbox"
                      className="focus-field h-[18px] w-[18px] rounded border-divider accent-admin-accent"
                      checked={row.include}
                      onChange={(e) => patchRow(index, { include: e.target.checked })}
                    />
                    {t("entry", { n: index + 1 })}
                  </label>
                  <textarea
                    aria-label={t("entryText", { n: index + 1 })}
                    rows={3}
                    value={row.text}
                    disabled={!row.include}
                    onChange={(e) => patchRow(index, { text: e.target.value })}
                    className={`${TEXTAREA_CLASS} ${PHONE_TEXT}`}
                  />
                  {row.duplicateOf && <p className="mt-1.5 text-[13px] leading-6 text-warning-text">{t("duplicate", { n: row.duplicateOf })}</p>}
                  {row.candidate.warnings.length > 0 && <p className="mt-1.5 text-[13px] leading-6 text-warning-text">{t("check")}</p>}
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap justify-end gap-2.5 border-t border-divider px-5 py-4">
              <button type="button" className={SECONDARY} onClick={() => setStage("paste")}>
                {t("back")}
              </button>
              <button type="button" className={PRIMARY} disabled={includedCount === 0} onClick={importNow}>
                {t("import", { count: includedCount })}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return createPortal(dialog, document.body);
}
