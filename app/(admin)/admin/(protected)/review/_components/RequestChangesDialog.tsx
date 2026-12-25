"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { CHANGE_REASONS, hasChangeRationale, type ChangeReason } from "@/lib/review/change-reasons";
import { usePresence } from "@/components/admin/shell/usePresence";

/**
 * Why a record goes back. The reasons can be counted across a term; the
 * sentence is what the editor acts on. Either one is enough.
 */
export default function RequestChangesDialog({
  open,
  title,
  record,
  sendLabel,
  busy,
  onClose,
  onSend,
}: {
  open: boolean;
  title: string;
  record: string;
  sendLabel: string;
  busy: boolean;
  onClose: () => void;
  onSend: (note: string, reasons: ChangeReason[]) => void;
}) {
  const t = useTranslations("adminReview.noteBox");
  const tReason = useTranslations("adminReview.reasons");
  const id = useId();
  const boxRef = useRef<HTMLFormElement>(null);
  const [note, setNote] = useState("");
  const [reasons, setReasons] = useState<ChangeReason[]>([]);
  const { mounted, state } = usePresence(open);

  // The listener below must see today's `busy` without being taken down and put
  // back, which would send the focus away and home again.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = () => !busy && onClose();
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    boxRef.current?.querySelector("input")?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab" || !boxRef.current) return;
      const stops = boxRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input, textarea");
      const [first, last] = [stops[0], stops[stops.length - 1]];
      const out = !boxRef.current.contains(document.activeElement);
      if (e.shiftKey ? out || document.activeElement === first : out || document.activeElement === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      opener?.focus();
    };
  }, [open]);

  if (!mounted) return null;

  return (
    <div
      className="adm-dialog"
      data-state={state}
      inert={!open}
      role={open ? "dialog" : undefined}
      aria-modal={open || undefined}
      aria-labelledby={`${id}-title`}
      onMouseDown={(e) => e.target === e.currentTarget && close.current()}
    >
      <form
        ref={boxRef}
        className="adm-dialog-box rev-ask"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && hasChangeRationale(reasons, note)) onSend(note, reasons);
        }}
      >
        <div className="rev-ask-head">
          <div>
            <h2 id={`${id}-title`}>{title}</h2>
            <p className="adm-meta">{record}</p>
          </div>
          <button type="button" className="adm-act" aria-label={t("close")} disabled={busy} onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="rev-ask-body">
          <fieldset>
            <legend>{t("reasonsLabel")}</legend>
            <div className="rev-reasons">
              {CHANGE_REASONS.map((reason) => (
                <label key={reason}>
                  <input
                    type="checkbox"
                    checked={reasons.includes(reason)}
                    onChange={(e) =>
                      setReasons((prev) => (e.target.checked ? [...prev, reason] : prev.filter((r) => r !== reason)))
                    }
                  />
                  {tReason(reason)}
                </label>
              ))}
            </div>
          </fieldset>
          <label htmlFor={`${id}-note`}>
            <strong>{t("noteLabel")}</strong> <span className="adm-meta">{t("recorded")}</span>
          </label>
          <textarea
            id={`${id}-note`}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("placeholder")}
          />
        </div>
        <div className="rev-ask-foot">
          <button type="button" className="adm-btn" disabled={busy} onClick={onClose}>
            {t("cancel")}
          </button>
          <button type="submit" className="adm-btn adm-btn--main" disabled={busy || !hasChangeRationale(reasons, note)}>
            {sendLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
