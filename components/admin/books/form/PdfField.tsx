"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Download, FileText, FileUp, X } from "lucide-react";
import { assignToInput } from "./files";

/**
 * The PDF of a book: a drop area while there is none, one line with "Replace"
 * once there is. Shared by the upload and the edit form.
 *
 * One input stays in place through both states, because the upload form reads
 * the chosen file back out of it on submit.
 */
export default function PdfField({
  id,
  name,
  inputRef,
  file,
  detail,
  warning,
  openHref,
  limit,
  busy,
  required,
  onPick,
  onCancel,
  cancelLabel,
}: {
  id: string;
  /** Give a name only where the form posts the file itself. */
  name?: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  /** Name of the chosen or stored file. Null shows the drop area. */
  file: string | null;
  /** Under the name: state, size, pages. */
  detail?: React.ReactNode;
  warning?: React.ReactNode;
  /** Opens the stored file. */
  openHref?: string;
  /** "100 MB" */
  limit: string;
  busy: boolean;
  required?: boolean;
  /** Null when the chooser came back empty. */
  onPick: (file: File | null) => void;
  /** Takes back a file that was chosen but not saved. */
  onCancel?: () => void;
  cancelLabel?: string;
}) {
  const t = useTranslations("adminUpload.single");
  const [over, setOver] = useState(false);

  const drop = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      if (!busy) setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(false);
      const dropped = e.dataTransfer.files?.[0];
      if (busy || !dropped) return;
      assignToInput(inputRef.current, dropped);
      onPick(dropped);
    },
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="file"
        accept=".pdf,application/pdf"
        aria-label={file ? t("replacePdfAria") : t("pdfFile")}
        required={required}
        disabled={busy}
        onChange={(e) => onPick(e.target.files?.[0] ?? null)}
        className="af-file sr-only"
      />
      {file ? (
        <div className="bkf-file" {...drop}>
          <FileText aria-hidden="true" />
          <div>
            <p className="adm-title">{file}</p>
            {detail && <p className="adm-meta">{detail}</p>}
            {warning && <p className="adm-meta adm-word--wait">{warning}</p>}
          </div>
          <div className="bkf-file-acts">
            {openHref && (
              <a href={openHref} target="_blank" rel="noopener noreferrer" className="adm-link">
                <Download aria-hidden="true" />
                {t("openPdf")}
              </a>
            )}
            <label htmlFor={id} className="adm-link bkf-pick" data-busy={busy ? "" : undefined}>
              <FileUp aria-hidden="true" />
              {t("replace")}
            </label>
            {onCancel && (
              <button type="button" onClick={onCancel} disabled={busy} className="adm-link">
                <X aria-hidden="true" />
                {cancelLabel}
              </button>
            )}
          </div>
        </div>
      ) : (
        <label
          htmlFor={id}
          className="af-drop"
          data-over={over ? "" : undefined}
          data-busy={busy ? "" : undefined}
          {...drop}
        >
          <FileText strokeWidth={1.75} aria-hidden="true" />
          <b>{t("clickSelectPdf")}</b>
          <span>{t("pdfConstraints", { limit })}</span>
          <span className="max-w-[420px]">{t("pdfSizeAdvice")}</span>
        </label>
      )}
    </div>
  );
}
