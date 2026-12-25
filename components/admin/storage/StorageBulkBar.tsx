"use client";

import { useTranslations } from "next-intl";
import { Download, Trash2, X } from "lucide-react";

/**
 * What can be done with the ticked files: the two things the storage service
 * can do in bulk. Trashing is drawn only when the server would allow it;
 * reading a file you can already open is the same act as downloading it.
 */
export default function StorageBulkBar({
  count,
  busy,
  canWrite,
  onDownload,
  onTrash,
  onClear,
}: {
  count: number;
  busy: boolean;
  canWrite: boolean;
  onDownload: () => void;
  onTrash: () => void;
  onClear: () => void;
}) {
  const t = useTranslations("adminStorage.bulk");

  if (count === 0) return null;

  return (
    <div
      role="region"
      aria-label={t("selectedRegion")}
      className="asys-bulk"
    >
      <b aria-live="polite">
        {t("selected", { count })}
      </b>

      <div className="flex flex-wrap items-center gap-x-5">
        <button
          type="button"
          onClick={onDownload}
          disabled={busy}
          className="adm-link"
        >
          <Download aria-hidden="true" />
          {t("download")}
        </button>

        {canWrite && (
          <button
            type="button"
            onClick={onTrash}
            disabled={busy}
            className="adm-link text-danger-text"
          >
            <Trash2 aria-hidden="true" />
            {busy ? t("working") : t("trash")}
          </button>
        )}

        <button
          type="button"
          onClick={onClear}
          disabled={busy}
          className="adm-link"
        >
          <X aria-hidden="true" />
          {t("clearSelection")}
        </button>
      </div>
    </div>
  );
}
