"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/admin/kit";
import BulkThesisActionBar from "@/components/admin/theses/BulkThesisActionBar";
import ThesesTable from "@/components/admin/theses/ThesesTable";
import ThesisDetails from "@/components/admin/theses/ThesisDetails";
import type { ThesisRowActions } from "@/components/admin/theses/ThesisActionsMenu";
import DeleteThesisDialog, { type DeleteTarget } from "@/components/admin/theses/DeleteThesisDialog";
import { ThesisEmptyState, ThesisNoResultsState } from "@/components/admin/theses/states/ThesisEmptyState";
import type { ThesisListRow, ThesisProgramOption } from "@/lib/admin/theses-shared";
import {
  toggleThesisPublishStatus,
  archiveThesis,
  unarchiveThesis,
  duplicateThesis,
  submitThesisForReview,
  verifyThesis,
  unverifyThesis,
  deleteThesis,
  bulkUpdateTheses,
  type BulkThesisAction,
} from "@/app/actions/theses";
import { useCan } from "@/components/admin/access/AdminCapabilities";

function toCsvValue(v: string | number | null | undefined): string {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportCsv(rows: ThesisListRow[], programs: ThesisProgramOption[]) {
  const header = ["Title", "Author(s)", "Advisor", "Program", "Cohort", "Academic Year", "Status", "DOI", "Views", "Downloads", "Published At", "Created At"];
  const lines = rows.map((r) => [
    r.title,
    r.authorNames,
    r.advisorName,
    programs.find((p) => p.code === r.program)?.label ?? r.program,
    r.cohort,
    r.academicYear,
    r.status,
    r.doi,
    r.viewCount,
    r.downloadCount,
    r.publishedAt,
    r.createdAt,
  ].map(toCsvValue).join(","));
  // The byte-order mark is what makes Excel read Khmer.
  const csv = [header.join(","), ...lines].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `theses-export-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ThesesListClient({
  rows,
  programs,
  hasAnyThesesAtAll,
  showing,
}: {
  rows: ThesisListRow[];
  programs: ThesisProgramOption[];
  /** Distinguishes "zero theses ever uploaded" from "zero theses match the current filters". */
  hasAnyThesesAtAll: boolean;
  /** The line with the number of theses; the bulk bar takes its place. */
  showing: React.ReactNode;
}) {
  const router = useRouter();
  const t = useTranslations("adminTheses.toasts");
  const toast = useToast();
  const [, startTransition] = useTransition();
  const canEdit = useCan("theses.edit");
  const [ticked, setSelectedIds] = useState<Set<string>>(new Set());
  // Only what is on this page: nothing may happen to a thesis nobody can see.
  const selectedIds = new Set(rows.filter((row) => ticked.has(row.id)).map((row) => row.id));
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [detailed, setDetailed] = useState<ThesisListRow | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const programLabel = (code: string | null) => programs.find((p) => p.code === code)?.label ?? code;

  function toggleSelect(id: string) {
    const next = new Set(selectedIds);
    if (!next.delete(id)) next.add(id);
    setSelectedIds(next);
  }

  function toggleSelectAll() {
    setSelectedIds(selectedIds.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)));
  }

  /*
    Row actions in this file come in two shapes: the older ones throw on
    failure, the newer ones return { success, error }. Handling both is
    deliberate — checking the returned result also fixes a latent bug where a
    rejected toggleThesisPublishStatus (which returns rather than throws) still
    toasted "updated".
  */
  async function runRowAction(
    id: string,
    fn: () => Promise<unknown>,
    successMessage?: string,
  ) {
    setBusyId(id);
    try {
      const result = (await fn()) as { success?: boolean; error?: string } | undefined;
      if (result && result.success === false) {
        toast.error(result.error ?? t("failed"));
        return;
      }
      toast.success(successMessage ?? t("updated"));
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusyId(null);
    }
  }

  async function runBulkAction(action: BulkThesisAction, payload?: { cohort?: string; academicYear?: string; program?: string }) {
    setBulkBusy(true);
    try {
      await bulkUpdateTheses(Array.from(selectedIds), action, payload);
      setSelectedIds(new Set());
      toast.success(t("updated"));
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
        await deleteThesis(deleteTarget.id);
      } else {
        await bulkUpdateTheses(deleteTarget.ids, "delete");
        setSelectedIds(new Set());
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

  if (rows.length === 0) {
    return hasAnyThesesAtAll ? (
      <>
        {showing}
        <ThesisNoResultsState />
      </>
    ) : (
      <ThesisEmptyState />
    );
  }

  const actions: ThesisRowActions = {
    onDetails: (thesis) => {
      setDetailed(thesis);
      setDetailsOpen(true);
    },
    onPublish: (id) => runRowAction(id, () => toggleThesisPublishStatus(id, true)),
    onUnpublish: (id) => runRowAction(id, () => toggleThesisPublishStatus(id, false)),
    onArchive: (id) => runRowAction(id, () => archiveThesis(id)),
    onUnarchive: (id) => runRowAction(id, () => unarchiveThesis(id)),
    onDuplicate: (id) => runRowAction(id, () => duplicateThesis(id)),
    onSubmitForReview: (id) => runRowAction(id, () => submitThesisForReview(id), t("submittedForReview")),
    onVerify: (id) => runRowAction(id, () => verifyThesis(id), t("verified")),
    onUnverify: (id) => runRowAction(id, () => unverifyThesis(id), t("unverified")),
    onDeleteRequest: (id, title) => setDeleteTarget({ kind: "single", id, title }),
  };

  return (
    <>
      {canEdit && selectedIds.size > 0 ? (
        <BulkThesisActionBar
          count={selectedIds.size}
          busy={bulkBusy}
          onPublish={() => runBulkAction("publish")}
          onUnpublish={() => runBulkAction("unpublish")}
          onChange={(field, value) => runBulkAction(field, { [field]: value })}
          onArchive={() => runBulkAction("archive")}
          onDelete={() => setDeleteTarget({ kind: "bulk", ids: Array.from(selectedIds) })}
          onExportCsv={() => exportCsv(rows.filter((r) => selectedIds.has(r.id)), programs)}
          onClear={() => setSelectedIds(new Set())}
        />
      ) : (
        showing
      )}

      <ThesesTable
        rows={rows}
        programLabel={programLabel}
        selectedIds={selectedIds}
        busyId={busyId}
        canEdit={canEdit}
        onToggleSelect={toggleSelect}
        onToggleSelectAll={toggleSelectAll}
        actions={actions}
      />

      <ThesisDetails
        open={detailsOpen}
        thesis={detailed}
        program={programLabel(detailed?.program ?? null)}
        canEdit={canEdit}
        onClose={() => setDetailsOpen(false)}
      />
      <DeleteThesisDialog target={deleteTarget} busy={bulkBusy} onCancel={() => setDeleteTarget(null)} onConfirm={confirmDelete} />
    </>
  );
}
