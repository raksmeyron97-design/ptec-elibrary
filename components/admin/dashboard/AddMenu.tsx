"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { BookMarked, ChevronDown, FileText, GraduationCap, Plus, type LucideIcon } from "lucide-react";

export type AddItemKey = "addThesis" | "addPublication" | "createPost";

/** Keys, not components, because the items come from the server. */
const ICONS: Record<AddItemKey, LucideIcon> = {
  addThesis: GraduationCap,
  addPublication: BookMarked,
  createPost: FileText,
};

/**
 * "Add book", with the other things a viewer may add behind the arrow beside
 * it. A viewer who cannot add books gets one button that opens the list.
 */
export default function AddMenu({
  primary,
  label,
  items,
}: {
  primary: { label: string; href: string } | null;
  /** Names the menu ("Create"). */
  label: string;
  items: { key: AddItemKey; label: string; href: string }[];
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const root = rootRef.current;
    root?.querySelector<HTMLAnchorElement>("[role=menuitem]")?.focus();
    const onPointer = (e: MouseEvent) => {
      if (!root?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const links = [...(root?.querySelectorAll<HTMLAnchorElement>("[role=menuitem]") ?? [])];
      if (links.length === 0) return;
      e.preventDefault();
      const at = links.indexOf(document.activeElement as HTMLAnchorElement);
      links[(at + (e.key === "ArrowDown" ? 1 : -1) + links.length) % links.length].focus();
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!primary && items.length === 0) return null;

  return (
    <div ref={rootRef} className="dash-add">
      {primary && (
        <Link href={primary.href}>
          <Plus aria-hidden="true" />
          {primary.label}
        </Link>
      )}
      {items.length > 0 && (
        <button
          ref={buttonRef}
          type="button"
          aria-label={primary ? label : undefined}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => setOpen((v) => !v)}
        >
          {!primary && label}
          <ChevronDown className="dash-chev" aria-hidden="true" />
        </button>
      )}
      {open && (
        <div id={menuId} role="menu" aria-label={label} className="dash-pop dash-pop--menu">
          {items.map((item) => {
            const Icon = ICONS[item.key];
            return (
              <Link key={item.key} href={item.href} role="menuitem" onClick={() => setOpen(false)}>
                <Icon aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
