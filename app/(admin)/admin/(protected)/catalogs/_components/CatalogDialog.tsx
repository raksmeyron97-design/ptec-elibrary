"use client";

import { useEffect, useId, useRef } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { usePresence } from "@/components/admin/shell/usePresence";

const STOPS =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), [tabindex="0"]';

/**
 * A larger popup for working on something without leaving the page: a box in the
 * middle, a sheet from the bottom on a phone. Escape and a press outside call
 * `onClose`; focus goes in when it opens and back to its button when it closes.
 */
export default function CatalogDialog({
  open,
  onClose,
  title,
  note,
  size = "md",
  foot,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** What stands under the title: an author, the steps of a wizard. */
  note?: React.ReactNode;
  size?: "sm" | "md" | "lg";
  foot?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useTranslations("adminCatalog.ui");
  const id = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const { mounted, state } = usePresence(open, 200);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    boxRef.current?.focus({ preventScroll: true });
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = before;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      // A question on top of this dialog has the keyboard.
      if (document.querySelector('.adm-dialog[data-state="open"]')) return;
      // A list open inside the dialog closes first; it has already used the key.
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
      if (e.key !== "Tab" || !boxRef.current) return;
      const stops = [...boxRef.current.querySelectorAll<HTMLElement>(STOPS)].filter((el) => el.offsetParent !== null);
      const at = stops.indexOf(document.activeElement as HTMLElement);
      if (stops.length > 0 && (e.shiftKey ? at <= 0 : at === stops.length - 1)) {
        e.preventDefault();
        stops[e.shiftKey ? stops.length - 1 : 0].focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <div className="cat-layer" data-state={state} inert={!open}>
      <div className="cat-dim" onClick={onClose} />
      <div
        ref={boxRef}
        className={`cat-box cat-box--${size}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
      >
        <div className="cat-box-head">
          <div>
            <h2 id={`${id}-title`}>{title}</h2>
            {note}
          </div>
          <button type="button" className="adm-act" aria-label={t("close")} onClick={onClose}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="cat-box-body">{children}</div>
        {foot && <div className="cat-box-foot">{foot}</div>}
      </div>
    </div>
  );
}
