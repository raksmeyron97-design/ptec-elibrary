"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { Check, FileSpreadsheet, FileText, Image as ImageIcon } from "lucide-react";

type Pick = {
  label: string;
  required?: boolean;
  ready: string | null;
  idle: string;
  accept: string;
  /** Takes a whole folder rather than one file. */
  folder?: boolean;
  icon: typeof FileText;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
};

/** The three things a bulk import reads: the CSV, the PDFs, the covers. */
export default function FilePicks({
  rows,
  pdfs,
  covers,
  disabled,
  onCsv,
  onPdfs,
  onCovers,
}: {
  rows: number;
  pdfs: number;
  covers: number;
  disabled: boolean;
  onCsv: Pick["onChange"];
  onPdfs: Pick["onChange"];
  onCovers: Pick["onChange"];
}) {
  const t = useTranslations("adminUpload.bulk");
  const uid = useId();
  const picks: Pick[] = [
    {
      label: t("csvLabel"),
      required: true,
      ready: rows > 0 ? t("csvReady", { count: rows }) : null,
      idle: t("selectCsv"),
      accept: ".csv,text/csv",
      icon: FileSpreadsheet,
      onChange: onCsv,
    },
    {
      label: t("pdfLabel"),
      required: true,
      ready: pdfs > 0 ? t("pdfReady", { count: pdfs }) : null,
      idle: t("selectPdfs"),
      accept: ".pdf,application/pdf",
      folder: true,
      icon: FileText,
      onChange: onPdfs,
    },
    {
      label: t("coverLabel"),
      ready: covers > 0 ? t("coversReady", { count: covers }) : null,
      idle: t("selectCovers"),
      accept: ".jpg,.jpeg,.png,.webp,.avif,image/jpeg,image/png,image/webp,image/avif",
      folder: true,
      icon: ImageIcon,
      onChange: onCovers,
    },
  ];

  return (
    <div className="bkf-picks">
      {picks.map(({ label, required, ready, idle, accept, folder, icon, onChange }, i) => {
        const Icon = ready ? Check : icon;
        return (
          <div key={accept} className="relative">
            <input
              id={`${uid}-${i}`}
              type="file"
              accept={accept}
              disabled={disabled}
              {...(folder
                ? ({ multiple: true, webkitdirectory: "", mozdirectory: "" } as Record<string, unknown>)
                : {})}
              className="af-file sr-only"
              onChange={onChange}
              // The same file or folder can be chosen again after a fix.
              onClick={(e) => {
                e.currentTarget.value = "";
              }}
            />
            <label
              htmlFor={`${uid}-${i}`}
              className="af-drop"
              data-ready={ready ? "" : undefined}
              data-busy={disabled ? "" : undefined}
            >
              <Icon strokeWidth={1.75} aria-hidden="true" />
              <b>
                {label}
                {required && <span className="af-req" aria-hidden="true">*</span>}
              </b>
              <span>{ready ?? idle}</span>
            </label>
          </div>
        );
      })}
    </div>
  );
}
