"use client";

import { useEffect, useId, useRef } from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePresence } from "@/components/admin/shell/usePresence";
import { BTN_DANGER_SOLID, BTN_PRIMARY, BTN_SECONDARY } from "./form/styles";

/**
 * Confirmation modal for destructive or consequential actions — the shared
 * replacement for `window.confirm()`. Generalized from the e-books delete
 * dialog: scroll lock, focus trap, Escape/backdrop cancel, busy state, focus
 * back to the opener. It animates in and out (`.adm-dialog`, app/admin-shell.css).
 */
export default function ConfirmDialog({
  open,
  title,
  description,
  hint,
  tone = "danger",
  confirmLabel,
  busyLabel,
  cancelLabel,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description?: React.ReactNode;
  /** Softer secondary line, e.g. a non-destructive alternative to suggest. */
  hint?: React.ReactNode;
  tone?: "danger" | "brand";
  confirmLabel: string;
  busyLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("adminShell.confirm");
  const baseId = useId();
  const headingId = `${baseId}-title`;
  const descriptionId = `${baseId}-description`;
  const confirmRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const { mounted, state } = usePresence(open);

  // Focus goes back to whatever opened the dialog. Its own effect, and first:
  // the one below runs again when `busy` changes, with the dialog still open.
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const box = dialogRef.current;
    return () => {
      const at = document.activeElement;
      // A caller that already moved focus (to the next row, say) keeps it.
      if (at && at !== document.body && !box?.contains(at)) return;
      if (opener && opener !== document.body && opener.isConnected) opener.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const focusTimer = window.setTimeout(() => confirmRef.current?.focus(), 0);

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) {
        onCancel();
        return;
      }
      if (e.key !== "Tab") return;
      const focusables = dialogRef.current?.querySelectorAll<HTMLElement>(
        "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])",
      );
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [open, busy, onCancel]);

  if (!mounted) return null;

  const danger = tone === "danger";
  const ToneIcon = danger ? AlertTriangle : HelpCircle;

  return (
    <div
      className="adm-dialog"
      data-state={state}
      inert={!open}
      onClick={() => open && !busy && onCancel()}
      // Only a picture once closed: it is still fading, but it is not a dialog.
      role={open ? "dialog" : undefined}
      aria-modal={open || undefined}
      aria-labelledby={headingId}
      aria-describedby={description ? descriptionId : undefined}
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        className="adm-dialog-box p-6"
      >
        <div className="mb-6 flex items-start gap-3.5">
          <span
            className={`mt-0.5 shrink-0 ${
              danger ? "text-danger" : "text-brand"
            }`}
            aria-hidden="true"
          >
            <ToneIcon className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h2 id={headingId} className="text-xl font-bold leading-snug text-text-heading">
              {title}
            </h2>
            {/* `div`, not `p`. Both slots are typed React.ReactNode, and a
                paragraph auto-closes the moment a caller passes a block
                element — the parser re-parents the rest, so the DOM stops
                matching what React server-rendered and hydration fails. It is
                invisible to jsdom and to a production build; it surfaced as a
                real hydration error the first time a dialog showed a book
                cover beside its title. Same failure `InfoTip` inside a `<p>`
                caused on the dashboard (see
                components/admin/dashboard/markup-nesting.test.ts). */}
            {description && (
              <div id={descriptionId} className="mt-2 text-base text-text-body">
                {description}
              </div>
            )}
            {hint && <div className="mt-2 text-sm text-text-muted">{hint}</div>}
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={BTN_SECONDARY}
          >
            {cancelLabel ?? t("cancel")}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={danger ? BTN_DANGER_SOLID : BTN_PRIMARY}
          >
            {busy ? (busyLabel ?? t("working")) : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
