"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";

/**
 * The "more" button of a row and its menu. The menu is drawn at the end of the
 * page and placed beside the button, so no list or table can cut it off.
 */
export default function RowMenu({
  label,
  disabled,
  children,
}: {
  /** Accessible name of the button and of the menu. */
  label: string;
  disabled?: boolean;
  /** The items, given a function that closes the menu. */
  children: (close: () => void) => React.ReactNode;
}) {
  const [place, setPlace] = useState<React.CSSProperties | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const open = place !== null;

  const measure = useCallback((): React.CSSProperties => {
    const r = button.current!.getBoundingClientRect();
    const below = window.innerHeight - r.bottom;
    const up = below < 300 && r.top > below;
    return {
      right: Math.max(8, window.innerWidth - r.right),
      ...(up
        ? { bottom: window.innerHeight - r.top + 4, maxHeight: r.top - 12 }
        : { top: r.bottom + 4, maxHeight: below - 12 }),
    };
  }, []);

  const close = useCallback(() => {
    setPlace(null);
    button.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const items = () => [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    items()[0]?.focus({ preventScroll: true });
    const onPointer = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setPlace(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.key === "Tab") return setPlace(null);
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const all = items();
      const at = all.indexOf(document.activeElement as HTMLElement);
      all[(at + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
    };
    const onMove = () => setPlace(measure());
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open, close, measure]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="adm-act"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setPlace(open ? null : measure())}
      >
        <MoreVertical aria-hidden="true" />
      </button>
      {place &&
        createPortal(
          <div ref={menu} role="menu" aria-label={label} className="ppl-menu" style={place}>
            {children(close)}
          </div>,
          document.body,
        )}
    </>
  );
}
