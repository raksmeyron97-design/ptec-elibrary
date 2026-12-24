"use client";

import { useEffect, useRef } from "react";
import { usePresence } from "./usePresence";

/**
 * A top bar button and the panel it opens: Create, notifications, account.
 *
 * Owns the three behaviours every one of them needs and used to write out
 * separately: a press outside closes it, Escape closes it and returns focus to
 * the button, and it animates both in and out. The parent owns `open`, so
 * opening one panel closes the others.
 */
export default function TopbarMenu({
  open,
  onOpenChange,
  label,
  button,
  buttonClassName,
  panelClassName = "",
  panelLabel,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Accessible name of the button. */
  label: string;
  button: React.ReactNode;
  buttonClassName: string;
  panelClassName?: string;
  /** Names the panel when it is a region of its own (notifications). */
  panelLabel?: string;
  children: React.ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { mounted, state } = usePresence(open);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) onOpenChange(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      onOpenChange(false);
      buttonRef.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div
      ref={rootRef}
      className="adm-menu"
      onBlur={(e) => {
        // Tabbing past the last item leaves the panel, so it closes behind you.
        if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) onOpenChange(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
        className={`${buttonClassName} focus-field`}
      >
        {button}
      </button>
      {mounted && (
        <div
          className={`adm-pop ${panelClassName}`}
          data-state={state}
          role={panelLabel ? "region" : undefined}
          aria-label={panelLabel}
          inert={!open}
        >
          {children}
        </div>
      )}
    </div>
  );
}
