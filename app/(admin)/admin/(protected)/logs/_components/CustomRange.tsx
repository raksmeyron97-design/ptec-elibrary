"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { INPUT_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";
import StorageDialogShell from "@/components/admin/storage/StorageDialogShell";
import { phnomPenhDay } from "@/components/admin/dashboard/formatters";

/**
 * Custom dates. They are day boundaries in Cambodia (UTC+7), not UTC: someone
 * picking "1 Aug" means the Cambodian first of August, and a bare
 * `2026-08-01` would silently start at 07:00 local.
 */
export default function CustomRange({
  active, start, end, onApply,
}: {
  active: boolean;
  start: string | null;
  end: string | null;
  onApply: (start: string, end: string) => void;
}) {
  const t = useTranslations("adminLogs.range");
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const invalid = from !== "" && to !== "" && from > to;

  const show = () => {
    setFrom((start && phnomPenhDay(start)) || "");
    setTo((end && phnomPenhDay(end)) || "");
    setOpen(true);
  };

  return (
    <>
      <button type="button" aria-pressed={active} aria-haspopup="dialog" onClick={show}>
        {t("custom")}
      </button>
      <StorageDialogShell
        open={open}
        title={t("customTitle")}
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" className="adm-link" onClick={() => setOpen(false)}>{t("cancel")}</button>
            <button type="submit" form="logs-dates" className="adm-btn adm-btn--main" disabled={!from || !to || invalid}>{t("apply")}</button>
          </>
        }
      >
        <form
          id="logs-dates"
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!from || !to || invalid) return;
            setOpen(false);
            onApply(`${from}T00:00:00.000+07:00`, `${to}T23:59:59.999+07:00`);
          }}
        >
          <label>
            <span className={LABEL_CLASS}>{t("start")}</span>
            <input type="date" className={INPUT_CLASS} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            <span className={LABEL_CLASS}>{t("end")}</span>
            <input type="date" className={INPUT_CLASS} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </label>
          {invalid && <p role="alert" className="text-danger-text sm:col-span-2">{t("invalid")}</p>}
        </form>
      </StorageDialogShell>
    </>
  );
}
