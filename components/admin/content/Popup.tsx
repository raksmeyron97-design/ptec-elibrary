"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { usePresence } from "@/components/admin/shell/usePresence";

const FOCUSABLE =
  'button:not([disabled]):not([tabindex="-1"]), a[href], input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), [tabindex="0"]';

/**
 * A panel over the page: previews, forms and pickers. It rises in and sinks
 * out, keeps the keyboard inside, closes on Escape or a click beside it, and
 * gives the focus back to what opened it. `children` stay in the page while it
 * fades, so keep what they show until the next opening.
 */
export default function Popup({
  open,
  onClose,
  title,
  tools,
  foot,
  size = "m",
  busy = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Controls beside the close button. */
  tools?: React.ReactNode;
  foot?: React.ReactNode;
  size?: "s" | "m" | "l";
  /** Work is under way: nothing closes it. */
  busy?: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations("adminContent");
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const { mounted, state } = usePresence(open);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  useEffect(() => {
    closeRef.current = onClose;
    busyRef.current = busy;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => {
      const box = boxRef.current;
      if (box?.contains(document.activeElement)) return;
      (box?.querySelector<HTMLElement>("[data-autofocus]") ?? box)?.focus({ preventScroll: true });
    }, 0);

    function onKeyDown(e: KeyboardEvent) {
      // A list or a second dialog opened from here takes the keys for itself.
      if (e.defaultPrevented || (document.activeElement !== document.body && !boxRef.current?.contains(document.activeElement))) return;
      if (e.key === "Escape") {
        if (!busyRef.current) closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const all = [...(boxRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((el) => el.offsetParent !== null);
      if (all.length === 0) return;
      const at = all.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && at <= 0) {
        e.preventDefault();
        all[all.length - 1].focus();
      } else if (!e.shiftKey && at === all.length - 1) {
        e.preventDefault();
        all[0].focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKeyDown);
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [open]);

  if (!mounted) return null;

  return createPortal(
    <div
      className="adm-dialog ct-popup"
      data-state={state}
      inert={!open}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && open && !busy) onClose();
      }}
    >
      <div
        ref={boxRef}
        role={open ? "dialog" : undefined}
        aria-modal={open || undefined}
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        className={`adm-dialog-box ct-popup-box ct-popup-box--${size}`}
      >
        <div className="ct-popup-head">
          <h2 id={`${id}-title`}>{title}</h2>
          {tools}
          <button type="button" className="adm-act" disabled={busy} aria-label={t("close")} title={t("close")} onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="ct-popup-body">{children}</div>
        {foot && <div className="ct-popup-foot">{foot}</div>}
      </div>
    </div>,
    document.body,
  );
}
