"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Archive, CalendarDays, CheckCircle2, Download, Trash2, Users, XCircle } from "lucide-react";
import BulkBar from "@/components/admin/content/BulkBar";
import { INPUT_CLASS } from "@/components/admin/kit/form";

type Field = "cohort" | "academicYear";

export default function BulkThesisActionBar({
  count,
  busy,
  onPublish,
  onUnpublish,
  onChange,
  onArchive,
  onDelete,
  onExportCsv,
  onClear,
}: {
  count: number;
  busy: boolean;
  onPublish: () => void;
  onUnpublish: () => void;
  onChange: (field: Field, value: string) => void;
  onArchive: () => void;
  onDelete: () => void;
  onExportCsv: () => void;
  onClear: () => void;
}) {
  const t = useTranslations("adminTheses.bulk");
  const [field, setField] = useState<Field | null>(null);
  const [value, setValue] = useState("");

  const toggle = (next: Field) => {
    setField(field === next ? null : next);
    setValue("");
  };
  const label = field === "cohort" ? t("newCohort") : t("newYear");

  return (
    <BulkBar
      label={t("toolbarLabel")}
      selected={t("selected", { count })}
      clearLabel={t("clearSelection")}
      onClear={onClear}
      extra={
        field && (
          <form
            key={field}
            className="ct-bulk-pick"
            onSubmit={(e) => {
              e.preventDefault();
              if (!value.trim()) return;
              setField(null);
              onChange(field, value.trim());
            }}
          >
            <label htmlFor="bulk-thesis-value">{label}</label>
            <input
              id="bulk-thesis-value"
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={field === "cohort" ? "4" : "2023-2024"}
              className={`${INPUT_CLASS} ct-bulk-input`}
            />
            <button type="submit" className="adm-btn adm-btn--main" disabled={busy || !value.trim()}>
              {t("applyTo", { count })}
            </button>
          </form>
        )
      }
    >
      <button type="button" className="adm-link" disabled={busy} onClick={onPublish}>
        <CheckCircle2 aria-hidden="true" /> {t("publish")}
      </button>
      <button type="button" className="adm-link" disabled={busy} onClick={onUnpublish}>
        <XCircle aria-hidden="true" /> {t("unpublish")}
      </button>
      <button type="button" className="adm-link" disabled={busy} aria-expanded={field === "cohort"} onClick={() => toggle("cohort")}>
        <Users aria-hidden="true" /> {t("changeCohort")}
      </button>
      <button type="button" className="adm-link" disabled={busy} aria-expanded={field === "academicYear"} onClick={() => toggle("academicYear")}>
        <CalendarDays aria-hidden="true" /> {t("changeYear")}
      </button>
      <button type="button" className="adm-link" disabled={busy} onClick={onArchive}>
        <Archive aria-hidden="true" /> {t("archive")}
      </button>
      <button type="button" className="adm-link" onClick={onExportCsv}>
        <Download aria-hidden="true" /> {t("exportCsv")}
      </button>
      <button type="button" className="adm-link ct-red" disabled={busy} onClick={onDelete}>
        <Trash2 aria-hidden="true" /> {t("delete")}
      </button>
    </BulkBar>
  );
}
