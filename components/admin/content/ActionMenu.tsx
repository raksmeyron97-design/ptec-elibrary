"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { MoreVertical, type LucideIcon } from "lucide-react";
import { usePresence } from "@/components/admin/shell/usePresence";

export type MenuItem = {
  key: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  newTab?: boolean;
  run?: () => void;
  danger?: boolean;
};

const WIDTH = 252;
const EDGE = 8;

/**
 * What can be done with one row. In a portal and `fixed`, so the list never
 * cuts it off; it follows its button while the page scrolls.
 */
export default function ActionMenu({ label, groups, busy = false }: { label: string; groups: (MenuItem | false | null | undefined)[][]; busy?: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { mounted, state } = usePresence(open);
  const [place, setPlace] = useState<React.CSSProperties>({});
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const shown = groups.map((group) => group.filter((item): item is MenuItem => Boolean(item))).filter((group) => group.length > 0);

  const measure = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const below = window.innerHeight - rect.bottom - EDGE;
    const above = rect.top - EDGE;
    const up = below < 340 && above > below;
    setPlace({
      left: Math.max(EDGE, Math.min(document.documentElement.clientWidth - WIDTH - EDGE, rect.right - WIDTH)),
      ...(up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 }),
      maxHeight: (up ? above : below) - 4,
      transformOrigin: up ? "100% 100%" : "100% 0",
    });
  };

  useEffect(() => {
    if (!open) return;
    const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const timer = window.setTimeout(() => items()[0]?.focus({ preventScroll: true }), 0);

    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" || e.key === "Tab") {
        if (e.key === "Escape") e.preventDefault();
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }
      const list = items();
      const at = list.indexOf(document.activeElement as HTMLElement);
      const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      list.at(to % list.length)?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [open]);

  // Focus goes back to the button first, so a dialog the action opens returns
  // it there when it closes.
  function choose(run?: () => void) {
    setOpen(false);
    buttonRef.current?.focus();
    run?.();
  }

  if (shown.length === 0) return null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="adm-act"
        disabled={busy}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        title={label}
        onClick={() => {
          measure();
          setOpen((v) => !v);
        }}
      >
        <MoreVertical aria-hidden="true" />
      </button>
      {mounted &&
        createPortal(
          <div ref={menuRef} id={id} role="menu" aria-label={label} className="ct-menu" data-state={state} inert={!open} style={{ width: WIDTH, ...place }}>
            {shown.map((group, i) => (
              <div key={i} role="group">
                {group.map((item) => {
                  const Icon = item.icon;
                  const props = { role: "menuitem", tabIndex: -1, className: `ct-menu-row${item.danger ? " ct-menu-row--danger" : ""}` };
                  const body = (
                    <>
                      <Icon aria-hidden="true" />
                      {item.label}
                    </>
                  );
                  return item.href ? (
                    <Link key={item.key} {...props} href={item.href} target={item.newTab ? "_blank" : undefined} onClick={() => choose()}>
                      {body}
                    </Link>
                  ) : (
                    <button key={item.key} {...props} type="button" onClick={() => choose(item.run)}>
                      {body}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
