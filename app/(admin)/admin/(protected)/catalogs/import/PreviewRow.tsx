"use client";

import { useLocale, useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import type { ImportIssue, RowStatus, ValidatedRow } from "@/lib/catalog-import";

export type RowState = RowStatus | "skipped";

const WORD: Record<RowState, string> = {
  ready: "adm-word--ok",
  warning: "adm-word--wait",
  error: "adm-word--bad",
  duplicate: "adm-word--go",
  skipped: "adm-word--plain",
};

/** One row of the file: what it is, what was found, and its values when opened. */
export default function PreviewRow({
  row,
  open,
  onToggle,
  onSkipToggle,
}: {
  row: ValidatedRow;
  open: boolean;
  onToggle: () => void;
  onSkipToggle: () => void;
}) {
  const t = useTranslations("adminCatalog.import.validate");
  const tf = useTranslations("adminCatalog.import.fields");
  const ti = useTranslations("adminCatalog.import.issue");
  const locale = useLocale();
  const n = row.normalized;
  const status: RowState = row.skipped ? "skipped" : row.status;
  // The checks write their sentence, with the values, in English. Khmer readers
  // get the same finding by its code, with the field it is about.
  const say = (issue: ImportIssue) =>
    locale === "en" || !ti.has(issue.code)
      ? issue.message
      : ti(issue.code, { field: issue.field ? tf(issue.field) : "" });
  const values: [string, string | number | null][] = [
    ["ISBN", n.isbn],
    [tf("copies_total"), n.copies_total ?? (n.barcode || n.accession_number ? 1 : null)],
    [tf("language"), n.language],
    [tf("category"), n.category],
    [tf("department"), n.department],
    [tf("ddc"), n.ddc],
    [tf("shelf_location"), n.shelf_location],
    [tf("barcode"), n.barcode],
    [tf("accession_number"), n.accession_number],
    [tf("year"), n.year],
    [t("cover"), n.cover_status === "none" ? null : t(`coverState.${n.cover_status}`)],
    [tf("keywords"), n.keywords.join(", ") || null],
  ];
  const id = `preview-${row.rowNumber}`;

  return (
    <>
      <tr data-off={row.skipped || undefined} data-open={open || undefined}>
        <td className="cat-code">{row.rowNumber}</td>
        <td>
          <div className="adm-title">{n.title || <span className="adm-word--bad">{t("missingTitle")}</span>}</div>
          <div className="cat-author">{n.author || t("missingAuthor")}</div>
        </td>
        <td>
          <div className={`adm-word ${WORD[status]}`}>{t(`statusLabel.${status}`)}</div>
          {row.issues.length > 0 && !open && (
            <div className="adm-meta">
              {say(row.issues[0])}
              {row.issues.length > 1 && ` ${t("moreIssues", { n: row.issues.length - 1 })}`}
            </div>
          )}
        </td>
        <td>
          <button
            type="button"
            className="adm-act"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls={id}
            aria-label={open ? t("hideDetails", { row: row.rowNumber }) : t("showDetails", { row: row.rowNumber })}
          >
            <ChevronDown aria-hidden="true" />
          </button>
        </td>
      </tr>
      {open && (
        <tr id={id} className="cat-preview-more">
          <td colSpan={4}>
            {row.issues.length === 0 ? (
              <p>{t("noIssues")}</p>
            ) : (
              <ul>
                {row.issues.map((issue, i) => (
                  <li key={i} className={issue.severity === "error" ? "cat-side-bad" : "cat-side-wait"}>{say(issue)}</li>
                ))}
              </ul>
            )}
            {row.duplicateMatch && <p>{t("matches", { title: row.duplicateMatch.existingTitle })}</p>}
            <dl className="cat-facts">
              {values
                .filter(([, v]) => v !== null)
                .map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
            <button type="button" className="adm-link" onClick={onSkipToggle}>
              {row.skipped ? t("restoreRow") : t("skipRow")}
            </button>
          </td>
        </tr>
      )}
    </>
  );
}
