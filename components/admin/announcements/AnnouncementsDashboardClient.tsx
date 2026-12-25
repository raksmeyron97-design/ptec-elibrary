"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Archive, Trash2 } from "lucide-react";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import BulkBar from "@/components/admin/content/BulkBar";
import { useLastTarget, useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";
import { useToast, ConfirmDialog } from "@/components/admin/kit";
import type { AnnouncementDetail } from "@/lib/admin/announcements/query";
import AnnouncementsTable from "./AnnouncementsTable";
import AnnouncementPreview from "./AnnouncementPreview";
import type { AnnouncementRowActions } from "./AnnouncementActionsMenu";
import { AnnouncementNoResultsState } from "./AnnouncementEmptyState";
import type { AnnouncementListRow } from "@/lib/admin/announcements/shared";
import {
  requestApproval,
  cancelScheduledAnnouncement,
  pauseAnnouncement,
  archiveAnnouncement,
  duplicateAnnouncement,
  resendFailedDeliveriesAction,
  deleteAnnouncement,
  bulkUpdateAnnouncements,
  getAnnouncementPreview,
  type BulkAnnouncementAction,
} from "@/app/(admin)/admin/(protected)/announcements/actions";

type DeleteTarget = { kind: "single"; id: string; name: string } | { kind: "bulk"; ids: string[] };

export default function AnnouncementsDashboardClient({
  rows,
  showing,
}: {
  rows: AnnouncementListRow[];
  /** The line with the number of results; the bulk bar takes its place. */
  showing: React.ReactNode;
}) {
  const router = useRouter();
  const t = useTranslations("adminAnnouncements.toasts");
  const toast = useToast();
  const [, startTransition] = useTransition();
  const canEdit = useCan("announcements.edit");
  const [ticked, setSelectedIds] = useState<Set<string>>(new Set());
  // Only what is on this page: nothing may happen to a row nobody can see.
  const selectedIds = new Set(rows.filter((row) => ticked.has(row.id)).map((row) => row.id));
  const [previewed, setPreviewed] = useState<AnnouncementListRow | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [detail, setDetail] = useState<{ id: string; data: AnnouncementDetail | "failed" } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const deleteShown = useLastTarget(deleteTarget);
  useReturnFocus(deleteTarget !== null);

  function openPreview(row: AnnouncementListRow) {
    setPreviewed(row);
    setPreviewOpen(true);
    setDetail(null);
    getAnnouncementPreview(row.id)
      .then((data) => setDetail({ id: row.id, data: data ?? "failed" }))
      .catch(() => setDetail({ id: row.id, data: "failed" }));
  }

  function toggleSelect(id: string) {
    const next = new Set(selectedIds);
    if (!next.delete(id)) next.add(id);
    setSelectedIds(next);
  }
  function toggleSelectAll() {
    setSelectedIds(selectedIds.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)));
  }

  async function runRowAction(id: string, fn: () => Promise<unknown>) {
    setBusyId(id);
    try {
      await fn();
      toast.success(t("updated"));
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusyId(null);
    }
  }

  async function runBulkAction(action: BulkAnnouncementAction) {
    setBulkBusy(true);
    try {
      const result = await bulkUpdateAnnouncements(Array.from(selectedIds), action);
      setSelectedIds(new Set());
      if (result.failed > 0) toast.error(t("bulkPartial", { success: result.success, failed: result.failed }));
      else toast.success(t("updated"));
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("bulkFailed"));
    } finally {
      setBulkBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBulkBusy(true);
    try {
      if (deleteTarget.kind === "single") {
        await deleteAnnouncement(deleteTarget.id);
      } else {
        const result = await bulkUpdateAnnouncements(deleteTarget.ids, "delete");
        setSelectedIds(new Set());
        if (result.failed > 0) {
          setDeleteTarget(null);
          toast.error(t("bulkPartial", { success: result.success, failed: result.failed }));
          startTransition(() => router.refresh());
          return;
        }
      }
      setDeleteTarget(null);
      toast.success(t("deleted"));
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("deleteFailed"));
    } finally {
      setBulkBusy(false);
    }
  }

  const actions: AnnouncementRowActions = {
    onPreview: openPreview,
    onRequestApproval: (id: string) => runRowAction(id, () => requestApproval(id)),
    onCancelSchedule: (id: string) => runRowAction(id, () => cancelScheduledAnnouncement(id)),
    onPause: (id: string) => runRowAction(id, () => pauseAnnouncement(id)),
    onArchive: (id: string) => runRowAction(id, () => archiveAnnouncement(id)),
    onDuplicate: (id: string) => runRowAction(id, async () => {
      const { id: newId } = await duplicateAnnouncement(id);
      router.push(`/admin/announcements/${newId}/edit`);
    }),
    onResendFailed: (id: string) => runRowAction(id, async () => {
      const { queued } = await resendFailedDeliveriesAction(id);
      if (queued === 0) toast.info(t("noRetryable"));
    }),
    onDeleteRequest: (id: string, name: string) => setDeleteTarget({ kind: "single", id, name }),
  };

  if (rows.length === 0) {
    return (
      <>
        {showing}
        <AnnouncementNoResultsState />
      </>
    );
  }

  const one = deleteShown?.kind === "single";
  return (
    <>
      {canEdit && selectedIds.size > 0 ? (
        <BulkBar label={t("bulkLabel")} selected={t("selectedCount", { count: selectedIds.size })} clearLabel={t("clearSelection")} onClear={() => setSelectedIds(new Set())}>
          <button type="button" className="adm-link" disabled={bulkBusy} onClick={() => runBulkAction("archive")}>
            <Archive aria-hidden="true" /> {t("bulkArchive")}
          </button>
          <button type="button" className="adm-link ct-red" disabled={bulkBusy} onClick={() => setDeleteTarget({ kind: "bulk", ids: Array.from(selectedIds) })}>
            <Trash2 aria-hidden="true" /> {t("bulkDelete")}
          </button>
        </BulkBar>
      ) : (
        showing
      )}

      <AnnouncementsTable
        rows={rows}
        selectedIds={selectedIds}
        busyId={busyId}
        canEdit={canEdit}
        onToggleSelect={toggleSelect}
        onToggleSelectAll={toggleSelectAll}
        actions={actions}
      />

      <AnnouncementPreview
        open={previewOpen}
        row={previewed}
        detail={detail && detail.id === previewed?.id ? detail.data : null}
        canEdit={canEdit}
        onClose={() => setPreviewOpen(false)}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={one ? t("deleteTitleSingle") : t("deleteTitleBulk", { count: deleteShown?.kind === "bulk" ? deleteShown.ids.length : 0 })}
        description={one ? t("deleteDescriptionSingle", { name: deleteShown.name }) : t("deleteDescriptionBulk")}
        hint={t("deleteHint")}
        confirmLabel={t("deleteConfirm")}
        busyLabel={t("deleting")}
        busy={bulkBusy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
