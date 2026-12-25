"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Copy, Download, ExternalLink, FolderInput, Link2, Pencil, RefreshCw, Trash2 } from "lucide-react";
import type { StorageFile } from "@/lib/types/storage";
import { adminStorageDownloadHref, fileKind, formatBytes } from "@/lib/admin/storage-shared";
import { resolveStorageFileUsageAction, type StorageUsageRef } from "@/app/actions/storage";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";
import FileThumb from "./FileThumb";
import StorageDialogShell from "./StorageDialogShell";
import type { StorageItemIntent } from "./StorageItemMenu";
import { folderLabel } from "./folders";

const WRITES = [
  ["rename", Pencil],
  ["move", FolderInput],
  ["copy", Copy],
  ["replace", RefreshCw],
] as const;

export default function FileDetailsDrawer({
  file,
  open,
  canWrite,
  uploaderName,
  onClose,
  onIntent,
}: {
  /** The last file opened: it stays while the dialog fades. */
  file: StorageFile;
  open: boolean;
  canWrite: boolean;
  /** Resolved display name for `file.uploadedBy`; undefined until the lookup
   *  lands, empty when the account no longer exists. Never a raw id. */
  uploaderName?: string;
  onClose: () => void;
  onIntent: (intent: StorageItemIntent) => void;
}) {
  const t = useTranslations("adminStorage.details");
  const tActions = useTranslations("adminStorage.actions");
  const tCat = useTranslations("adminStorage.categories");
  const tVisibility = useTranslations("adminStorage.visibility");
  const time = dateTimeFormat(useLocale(), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const [usage, setUsage] = useState<{ key: string; refs: StorageUsageRef[]; checked: boolean } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    const key = file.storageKey;
    resolveStorageFileUsageAction(key).then((res) => {
      if (alive) setUsage(res.ok ? { key, refs: res.data.refs, checked: res.data.checkedAllSources } : { key, refs: [], checked: false });
    });
    return () => {
      alive = false;
    };
  }, [file.storageKey]);

  const kind = fileKind(file.extension);
  const known = usage?.key === file.storageKey ? usage : null;
  const facts: [string, React.ReactNode][] = [
    [t("filename"), file.name],
    [t("fileType"), file.extension.toUpperCase()],
    [t("fileSize"), formatBytes(file.size)],
    [t("category"), folderLabel(file.folder, tCat)],
    [t("visibility"), tVisibility(file.visibility)],
    [t("uploaded"), time.format(new Date(file.createdAt))],
    [t("modified"), time.format(new Date(file.updatedAt))],
  ];
  if (file.uploadedBy) facts.push([t("uploadedBy"), uploaderName || t("unknownUploader")]);

  async function copyChecksum(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* No clipboard: the start of the hash can still be selected. */
    }
  }

  return (
    <StorageDialogShell
      open={open}
      title={file.originalName}
      size="l"
      onClose={onClose}
      footer={
        <>
          <a href={adminStorageDownloadHref(file.storageKey, "download")} className="adm-btn adm-btn--main">
            <Download aria-hidden="true" />
            {tActions("download")}
          </a>
          {canWrite && (
            <button type="button" className="adm-link text-danger-text" onClick={() => onIntent("trash")}>
              <Trash2 aria-hidden="true" />
              {tActions("trash")}
            </button>
          )}
        </>
      }
    >
      <div className="asys-details">
        <div>
          <div className="asys-preview">
            {kind === "image" ? (
              // eslint-disable-next-line @next/next/no-img-element -- the app's own proxy route
              <img src={adminStorageDownloadHref(file.storageKey, "preview")} alt="" />
            ) : (
              <FileThumb file={file} />
            )}
          </div>
          {kind === "other" ? (
            <p className="adm-meta">{t("noPreview")}</p>
          ) : (
            <a href={adminStorageDownloadHref(file.storageKey, "preview")} target="_blank" rel="noreferrer" className="adm-link">
              {tActions("preview")}
              <ExternalLink aria-hidden="true" />
            </a>
          )}
          <div className="asys-details-acts">
            <button type="button" className="adm-link" onClick={() => onIntent("copyLink")}>
              <Link2 aria-hidden="true" />
              {tActions("copyLink")}
            </button>
            {canWrite &&
              WRITES.map(([intent, Icon]) => (
                <button key={intent} type="button" className="adm-link" onClick={() => onIntent(intent)}>
                  <Icon aria-hidden="true" />
                  {tActions(intent)}
                </button>
              ))}
          </div>
        </div>
        <div className="min-w-0">
          <dl className="asys-facts">
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
            {file.checksum && (
              <div>
                <dt>{t("checksum")}</dt>
                <dd>
                  {/* Comparing is all a checksum is for, so the button copies
                      the whole of it. */}
                  <button type="button" className="adm-link" onClick={() => copyChecksum(file.checksum as string)} aria-label={t("copyChecksum")}>
                    {copied ? t("copied") : <code>{`${file.checksum.slice(0, 12)}…`}</code>}
                  </button>
                </dd>
              </div>
            )}
          </dl>
          <h3 className="mt-5 font-bold">{t("usedBy")}</h3>
          {known === null ? (
            <div className="dash-wait mt-2 h-5 w-4/5 rounded" aria-hidden="true" />
          ) : known.refs.length === 0 ? (
            <p className="adm-meta">{known.checked ? t("usedByNone") : t("usedByUnknown")}</p>
          ) : (
            <ul className="ains-list">
              {known.refs.map((ref, i) => (
                <li key={`${ref.table}-${ref.id}-${i}`}>
                  <div className="min-w-0">
                    <p className="adm-title" dir="auto">
                      {ref.title ?? ref.id}
                    </p>
                    <p className="adm-meta">{t.has(`tables.${ref.table}` as never) ? t(`tables.${ref.table}` as never) : ref.table}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </StorageDialogShell>
  );
}
