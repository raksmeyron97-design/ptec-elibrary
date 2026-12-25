"use client";

import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/admin/kit";
import FileDetailsDrawer from "@/components/admin/storage/FileDetailsDrawer";
import MoveDialog from "@/components/admin/storage/MoveDialog";
import NewFolderDialog from "@/components/admin/storage/NewFolderDialog";
import PurgeConfirmDialog from "@/components/admin/storage/PurgeConfirmDialog";
import RenameDialog from "@/components/admin/storage/RenameDialog";
import UploadDialog from "@/components/admin/storage/UploadDialog";
import type { StorageFile } from "@/lib/types/storage";
import type { useStorageActions } from "./useStorageActions";
import type { useStorageTrash } from "./useStorageTrash";

export default function StorageDialogs({
  actions,
  trash,
  folder,
  selectedFiles,
  uploaderNames,
  retentionDays,
  canWrite,
  onUploaded,
}: {
  actions: ReturnType<typeof useStorageActions>;
  trash: ReturnType<typeof useStorageTrash>;
  folder: string;
  selectedFiles: StorageFile[];
  uploaderNames: Record<string, string>;
  retentionDays: number;
  canWrite: boolean;
  onUploaded: () => void;
}) {
  const t = useTranslations("adminStorage");
  const { dialog, file, busy, error, close } = actions;
  const count = selectedFiles.length;
  return (
    <>
      <UploadDialog open={dialog === "upload"} defaultFolder={folder} onClose={close} onUploaded={onUploaded} />
      <NewFolderDialog open={dialog === "folder"} parentFolder={folder} busy={busy} error={error} onClose={close} onCreate={actions.createFolder} />
      <RenameDialog file={dialog === "rename" ? file : null} busy={busy} error={error} onClose={close} onRename={actions.rename} />
      <MoveDialog file={dialog === "move" ? file : null} busy={busy} error={error} onClose={close} onMove={actions.move} />
      {file && (
        <FileDetailsDrawer
          file={file}
          open={dialog === "details"}
          canWrite={canWrite}
          uploaderName={file.uploadedBy ? uploaderNames[file.uploadedBy] : undefined}
          onClose={close}
          onIntent={(intent) => actions.handle(file, intent)}
        />
      )}
      <ConfirmDialog
        open={dialog === "trash"}
        title={t("trashDialog.title")}
        description={file ? t("trashDialog.body", { name: file.originalName }) : ""}
        tone="danger"
        confirmLabel={t("trashDialog.confirm")}
        cancelLabel={t("trashDialog.cancel")}
        busy={busy}
        onCancel={close}
        onConfirm={actions.trash}
      />
      <ConfirmDialog
        open={dialog === "bulkTrash"}
        title={t("bulk.trashTitle", { count })}
        description={t("bulk.trashBody", { count, days: retentionDays })}
        tone="danger"
        confirmLabel={t("bulk.trashConfirm")}
        cancelLabel={t("trashDialog.cancel")}
        busy={busy}
        onCancel={close}
        onConfirm={() => actions.trashAll(selectedFiles)}
      />
      <PurgeConfirmDialog file={trash.target} busy={trash.purging} onClose={() => trash.ask(null)} onConfirm={trash.purge} />
    </>
  );
}
