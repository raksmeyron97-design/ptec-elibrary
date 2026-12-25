"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

/**
 * The frame of every popup with fields or a list on the pages about people:
 * backdrop, scroll lock, Escape, and a real focus trap.
 *
 * The previous review dialog focused its close button and listened for Escape
 * but never trapped Tab, so a keyboard user tabbing past "Confirm & save"
 * landed back in the permission grid *behind* the modal — able to change the
 * very values the dialog was asking them to confirm.
 */
export default function DialogShell({
  open,
  title,
  subtitle,
  busy = false,
  onClose,
  children,
  footer,
  closeLabel,
  size,
}: {
  open: boolean;
  title: string;
  subtitle?: React.ReactNode;
  busy?: boolean;
  onClose: () => void;
  children: React.ReactNode;
  footer: React.ReactNode;
  closeLabel: string;
  size?: "sm";
}) {
  const baseId = useId();
  const headingId = `${baseId}-title`;
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // `onClose` and `busy` are read through refs so the effect below can depend
  // on `open` alone. Keyed on the props themselves it re-ran on every parent
  // render — and since it focuses the close button on entry, choosing an option
  // inside the conflict dialog (a parent state change) pulled focus straight
  // back out of the control the user had just operated.
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  // Refreshed in an effect rather than during render: a ref written while
  // rendering is invisible to React's own bookkeeping, and the lint rule that
  // catches it is right. An unkeyed effect runs after every commit, which is
  // well before any keydown the handler below could receive.
  useEffect(() => {
    onCloseRef.current = onClose;
    busyRef.current = busy;
  });

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => closeRef.current?.focus(), 0);

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !busyRef.current) {
        onCloseRef.current();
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
      document.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(timer);
      document.body.style.overflow = "";
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="adm-dialog" data-state="open" onClick={busy ? undefined : onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        data-size={size}
        className="adm-dialog-box ppl-box"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ppl-box-head">
          <div>
            <h2 id={headingId} className="ppl-h">{title}</h2>
            {subtitle && <div className="ppl-sub">{subtitle}</div>}
          </div>
          <button ref={closeRef} type="button" onClick={onClose} disabled={busy} aria-label={closeLabel} className="adm-act">
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="ppl-box-body">{children}</div>
        <div className="ppl-box-foot">{footer}</div>
      </div>
    </div>
  );
}
