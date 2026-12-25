"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ERROR_CLASS, FormSelect, HINT_CLASS } from "@/components/admin/kit/form";
import StorageDialogShell from "./StorageDialogShell";
import type { StorageFile } from "@/lib/types/storage";
import { STORAGE_CATEGORIES } from "@/lib/types/storage";
import { resolveStorageFileUsageAction } from "@/app/actions/storage";

export default function MoveDialog({
  file,
  busy,
  error,
  onClose,
  onMove,
}: {
  file: StorageFile | null;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onMove: (destinationFolder: string) => void;
}) {
  const t = useTranslations("adminStorage.move");
  const tCat = useTranslations("adminStorage.categories");
  const [destination, setDestination] = useState(file?.folder.split("/")[0] ?? STORAGE_CATEGORIES[0]);
  const [usageCount, setUsageCount] = useState<number | null>(null);
  const [usageChecked, setUsageChecked] = useState(true);

  useEffect(() => {
    if (!file) return;
    setDestination(file.folder.split("/")[0] ?? STORAGE_CATEGORIES[0]);
    setUsageCount(null);
    let alive = true;
    resolveStorageFileUsageAction(file.storageKey).then((res) => {
      if (!alive) return;
      if (res.ok) { setUsageCount(res.data.refs.length); setUsageChecked(res.data.checkedAllSources); }
      else { setUsageCount(null); setUsageChecked(false); }
    });
    return () => { alive = false; };
  }, [file]);

  return (
    <StorageDialogShell open={!!file} title={t("title")} busy={busy} onClose={onClose} footer={
      <>
        <button type="button" onClick={onClose} disabled={busy} className="adm-btn">{t("cancel")}</button>
        <button type="button" onClick={() => onMove(destination)} disabled={busy} className="adm-btn adm-btn--main">
          {t("move")}
        </button>
      </>
    }>
      <FormSelect
        name=""
        label={t("destination")}
        value={destination}
        onChange={setDestination}
        options={STORAGE_CATEGORIES.map((c) => ({ value: c, label: tCat(c) }))}
      />

      {usageCount !== null && usageCount > 0 && (
        <p className="ains-note">{t("usageWarning", { count: usageCount })}</p>
      )}
      {!usageChecked && (
        <p className={HINT_CLASS}>{t("usageUnknown")}</p>
      )}
      {error && <p className={ERROR_CLASS} role="alert">{error}</p>}
    </StorageDialogShell>
  );
}
