"use client";

import { useTranslations } from "next-intl";
import { Archive, Pencil, Trash2 } from "lucide-react";
import { normalizeCopyStatus, type CopyStatus } from "@/lib/catalog";
import type { CatalogCopy } from "../../copy-actions";
import Picker from "../Picker";

const STATUS_WORD: Record<CopyStatus, string> = {
  available: "adm-word--ok",
  on_loan: "adm-word--wait",
  reserved: "adm-word--wait",
  reference_only: "adm-word--plain",
  processing: "adm-word--plain",
  in_repair: "adm-word--wait",
  damaged: "adm-word--bad",
  lost: "adm-word--bad",
  missing: "adm-word--bad",
  withdrawn: "adm-word--plain",
};

/** One saved copy: which it is, where it stands, its status, and what can be done. */
export default function CopyRow({
  copy,
  statuses,
  statusLocked,
  canDelete,
  busy,
  onStatus,
  onEdit,
  onAsk,
}: {
  copy: CatalogCopy;
  statuses: readonly CopyStatus[];
  /** On loan or reserved in Koha: its circulation decides, so it is shown, not offered. */
  statusLocked: boolean;
  /** A copy Koha holds is withdrawn, never deleted. */
  canDelete: boolean;
  busy: boolean;
  onStatus: (status: CopyStatus) => void;
  onEdit: () => void;
  onAsk: (kind: "archive" | "delete") => void;
}) {
  const t = useTranslations("adminCatalog.copies");
  const status = normalizeCopyStatus(copy.status);
  const withdrawn = status === "withdrawn";
  const n = String(copy.copy_number ?? copy.barcode ?? "");
  const facts: [string, string | null | undefined][] = [
    [t("col.shelf"), copy.shelf_location],
    [t("col.callNumber"), copy.call_number],
    [t("col.accession"), copy.accession_number],
    [t("field.condition"), copy.condition],
    [t("field.holdingLibrary"), copy.holding_library],
    [t("col.notes"), copy.notes],
  ];

  return (
    <div className="cat-copy" data-off={withdrawn || undefined}>
      <div className="cat-copy-id">
        <strong>{copy.copy_number != null ? t("copyN", { n: String(copy.copy_number) }) : t("copyNoNumber")}</strong>
        {copy.barcode && <span className="cat-code">{copy.barcode}</span>}
      </div>
      <dl className="cat-copy-facts">
        {facts.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ),
        )}
      </dl>
      <div className="cat-copy-status">
        {withdrawn || statusLocked ? (
          <>
            <span className={`adm-word ${STATUS_WORD[status]}`}>{t(`status.${status}`)}</span>
            {statusLocked && !withdrawn && <span className="adm-meta">{t("atDesk")}</span>}
          </>
        ) : (
          <Picker
            name={`status-${copy.id}`}
            label={t("statusOf", { n })}
            value={status}
            disabled={busy}
            onChange={(v) => onStatus(v as CopyStatus)}
            options={statuses.map((s) => ({ value: s, label: t(`status.${s}`) }))}
          />
        )}
      </div>
      <div className="cat-acts">
        <button type="button" className="adm-act" aria-label={t("edit", { n })} onClick={onEdit}>
          <Pencil aria-hidden="true" />
        </button>
        {!withdrawn && (
          <button type="button" className="adm-act" aria-label={t("withdraw", { n })} onClick={() => onAsk("archive")}>
            <Archive aria-hidden="true" />
          </button>
        )}
        {canDelete && (
          <button type="button" className="adm-act adm-act--danger" aria-label={t("delete", { n })} onClick={() => onAsk("delete")}>
            <Trash2 aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
