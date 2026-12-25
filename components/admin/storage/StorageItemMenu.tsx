"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { MoreVertical, Eye, Download, Pencil, FolderInput, Copy, Link2, RefreshCw, Trash2 } from "lucide-react";
import type { StorageFile } from "@/lib/types/storage";

export type StorageItemIntent = "preview" | "download" | "rename" | "move" | "copy" | "copyLink" | "replace" | "trash";

export default function StorageItemMenu({
  file,
  canWrite,
  busy,
  onIntent,
}: {
  file: StorageFile;
  canWrite: boolean;
  busy: boolean;
  onIntent: (intent: StorageItemIntent) => void;
}) {
  const t = useTranslations("adminStorage.actions");
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [menuPosition, setMenuPosition] = useState<React.CSSProperties | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const menuWidth = 224;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const dropUp = spaceBelow < 320 && spaceAbove > spaceBelow;

    setMenuPosition({
      position: "fixed",
      zIndex: 60,
      right: "auto",
      width: `${menuWidth}px`,
      top: dropUp ? undefined : `${rect.bottom + 4}px`,
      bottom: dropUp ? `${window.innerHeight - rect.top + 4}px` : undefined,
      left: `${Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.right - menuWidth))}px`,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    function onClick(e: MouseEvent) {
      if (menuRef.current?.contains(e.target as Node) || buttonRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { setOpen(false); buttonRef.current?.focus(); }
    }
    const handleScrollOrResize = () => updatePosition();
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [open, updatePosition]);

  // The keyboard goes to the first row; arrows walk the menu.
  useEffect(() => {
    if (open && menuPosition) menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    // Only when it opens: a scroll moves the menu but must not move the focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function onMenuKey(e: React.KeyboardEvent) {
    if (e.key === "Tab") setOpen(false);
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const rows = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = rows.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1);
    rows.at(at % rows.length)?.focus();
  }

  function run(intent: StorageItemIntent) {
    setOpen(false);
    // A dialog that opens from here gives the focus back to this button.
    buttonRef.current?.focus();
    onIntent(intent);
  }

  return (
    <div className="adm-menu">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          if (!open) updatePosition();
          setOpen((v) => !v);
        }}
        disabled={busy}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t("moreActions")}: ${file.originalName}`}
        className="adm-act"
      >
        <MoreVertical aria-hidden="true" />
      </button>
      {open && mounted && menuPosition && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={file.originalName}
          onKeyDown={onMenuKey}
          style={menuPosition}
          className="adm-pop"
        >
          <div className="adm-pop-list">
          <button type="button" role="menuitem" className="adm-pop-row" onClick={() => run("preview")}><Eye className="adm-row-ico" aria-hidden="true" /> {t("preview")}</button>
          <button type="button" role="menuitem" className="adm-pop-row" onClick={() => run("download")}><Download className="adm-row-ico" aria-hidden="true" /> {t("download")}</button>
          <button type="button" role="menuitem" className="adm-pop-row" onClick={() => run("copyLink")}><Link2 className="adm-row-ico" aria-hidden="true" /> {t("copyLink")}</button>
          {canWrite && (
            <>
              <div className="adm-pop-apart" role="separator" />
              <button type="button" role="menuitem" className="adm-pop-row" onClick={() => run("rename")}><Pencil className="adm-row-ico" aria-hidden="true" /> {t("rename")}</button>
              <button type="button" role="menuitem" className="adm-pop-row" onClick={() => run("move")}><FolderInput className="adm-row-ico" aria-hidden="true" /> {t("move")}</button>
              <button type="button" role="menuitem" className="adm-pop-row" onClick={() => run("copy")}><Copy className="adm-row-ico" aria-hidden="true" /> {t("copy")}</button>
              <button type="button" role="menuitem" className="adm-pop-row" onClick={() => run("replace")}><RefreshCw className="adm-row-ico" aria-hidden="true" /> {t("replace")}</button>
              <div className="adm-pop-apart" role="separator" />
              <button type="button" role="menuitem" className="adm-pop-row text-danger-text" onClick={() => run("trash")}><Trash2 className="adm-row-ico" aria-hidden="true" /> {t("trash")}</button>
            </>
          )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
