"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FolderOpen } from "lucide-react";
import type { StorageFile } from "@/lib/types/storage";
import { searchStorageFilesAction } from "@/app/actions/storage";
import { formatBytes } from "@/lib/admin/storage-shared";
import { SearchField } from "@/components/admin/kit";
import FileThumb from "./FileThumb";
import StorageDialogShell from "./StorageDialogShell";
import "@/app/admin-system.css";

/**
 * Reusable "Choose from Storage" picker for existing content-authoring forms
 * (team photos, book covers, post images, ...). Deliberately does NOT try to
 * refactor every upload workflow — it's a self-contained button + dialog
 * that a form drops in next to its existing "Upload new file" control and
 * wires to a single onSelect(file) callback. See TeamForm.tsx for the first
 * integration.
 */
export default function StoragePicker({
  folder,
  acceptExtensions,
  onSelect,
  triggerClassName,
  triggerLabel,
}: {
  /** Restrict search to one category, or omit to search everywhere. */
  folder?: string;
  /** e.g. ["jpg","jpeg","png","webp","avif","gif"] for image-only fields. */
  acceptExtensions?: string[];
  onSelect: (file: StorageFile) => void;
  triggerClassName?: string;
  triggerLabel?: string;
}) {
  const t = useTranslations("adminStorage.picker");
  const tStates = useTranslations("adminStorage.states");
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<StorageFile[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const requestGen = useRef(0);

  useEffect(() => {
    if (!open) return;
    const gen = ++requestGen.current;
    setLoading(true);
    const handle = setTimeout(async () => {
      const res = await searchStorageFilesAction({ q: q.trim() || undefined, folder, status: "active", limit: 60 });
      if (gen !== requestGen.current) return;
      setLoading(false);
      if (!res.ok) {
        if (res.error.code === "FORBIDDEN") setForbidden(true);
        setResults([]);
        return;
      }
      const filtered = acceptExtensions?.length
        ? res.data.items.filter((f) => acceptExtensions.includes(f.extension.toLowerCase()))
        : res.data.items;
      setResults(filtered);
    }, q ? 300 : 0);
    return () => clearTimeout(handle);
  }, [open, q, folder, acceptExtensions]);

  function confirm() {
    const file = results?.find((f) => f.storageKey === selectedKey);
    if (!file) return;
    onSelect(file);
    setOpen(false);
    setQ("");
    setSelectedKey(null);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setOpen(true); setForbidden(false); }}
        className={triggerClassName ?? "adm-btn"}
      >
        <FolderOpen className="h-4 w-4" /> {triggerLabel ?? t("chooseExisting")}
      </button>

      <StorageDialogShell
        open={open}
        title={t("title")}
        size="l"
        onClose={() => setOpen(false)}
        footer={
          <>
            <button type="button" onClick={confirm} disabled={!selectedKey} className="adm-btn adm-btn--main">
              {t("select")}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="adm-link">
              {t("cancel")}
            </button>
          </>
        }
      >
        <SearchField value={q} onChange={setQ} placeholder={t("searchPlaceholder")} />
        <div className="asys-pick">
          {forbidden ? (
            <p className="ains-none">{tStates("forbidden")}</p>
          ) : loading ? (
            <ul className="asys-grid" aria-busy="true">
              {Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="dash-wait h-36 rounded" />
              ))}
            </ul>
          ) : !results || results.length === 0 ? (
            <p className="ains-none">{t("noMatches")}</p>
          ) : (
            <ul className="asys-grid">
              {results.map((file) => (
                <li key={file.storageKey}>
                  <button
                    type="button"
                    className="asys-choice"
                    aria-pressed={selectedKey === file.storageKey}
                    onClick={() => setSelectedKey(file.storageKey)}
                    onDoubleClick={confirm}
                  >
                    <span className="asys-shot">
                      <FileThumb file={file} />
                    </span>
                    <b dir="auto">{file.originalName}</b>
                    <small>{formatBytes(file.size)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </StorageDialogShell>
    </>
  );
}
