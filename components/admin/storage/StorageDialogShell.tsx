"use client";

import { useEffect, useId } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePresence } from "@/components/admin/shell/usePresence";
import { useFocusTrap } from "@/lib/hooks/useFocusTrap";
import "@/app/admin-insights.css";

/** Shared modal shell (focus trap, Escape, backdrop click) for small form
 *  dialogs: the storage module's and the search-insights one. The behaviour of
 *  components/admin/kit/ConfirmDialog.tsx, around an arbitrary form body. */
export default function StorageDialogShell({
  open,
  title,
  note,
  size = "m",
  onClose,
  busy = false,
  children,
  footer,
}: {
  open: boolean;
  title: string;
  note?: React.ReactNode;
  size?: "m" | "l";
  onClose: () => void;
  busy?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const t = useTranslations("adminStorage.dialog");
  const headingId = useId();
  const { mounted, state } = usePresence(open);
  const boxRef = useFocusTrap<HTMLDivElement>(open, { initialFocus: ".ains-dialog-body :is(input, textarea, button)" });

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !busy) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, busy, onClose]);

  if (!mounted) return null;

  return createPortal(
    <div className="adm-dialog" data-state={state} inert={!open} onClick={(e) => e.target === e.currentTarget && open && !busy && onClose()}>
      <div
        ref={boxRef}
        role={open ? "dialog" : undefined}
        aria-modal={open || undefined}
        aria-labelledby={headingId}
        tabIndex={-1}
        className="adm-dialog-box ains-dialog"
        data-size={size}
      >
        <div className="ains-dialog-head">
          <div className="min-w-0">
            <h2 id={headingId} className="ains-h" dir="auto">
              {title}
            </h2>
            {note && <p className="ains-sub">{note}</p>}
          </div>
          <button type="button" className="adm-act" onClick={onClose} disabled={busy} aria-label={t("close")} title={t("close")}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="ains-dialog-body">{children}</div>
        {footer && <div className="ains-dialog-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
