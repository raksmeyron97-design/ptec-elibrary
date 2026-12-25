"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, FolderPlus } from "lucide-react";

import { useCan } from "@/components/admin/access/AdminCapabilities";
import { ConfirmDialog, EmptyState, useToast } from "@/components/admin/kit";
import { BTN_PRIMARY } from "@/components/admin/kit/form";
import SectionDialog from "../../../_components/SectionDialog";
import SectionRow from "../../../_components/SectionRow";
import { TeamHeader } from "../../../_components/TeamHeader";
import { useNames } from "../../../_components/parts";
import {
  createCommitteeSection,
  deleteCommitteeSection,
  reorderCommitteeSection,
  toggleCommitteeSectionActive,
  updateCommitteeSection,
  type ActionResult,
  type CommitteeSectionRow,
} from "../../actions";

/**
 * Committee sections. Two layouts, and the choice is editorial: `leadership`
 * gives the few office-holders a prominent, centred place; `grid` is the
 * standard list. The public page never hard-codes "Head" or "Deputy Head" — it
 * asks the section which layout it wants.
 */
export default function CommitteeSectionsClient({
  sections,
  seatCounts,
}: {
  sections: CommitteeSectionRow[];
  seatCounts: Record<string, number>;
}) {
  const t = useTranslations("adminTeam");
  const names = useNames();
  const router = useRouter();
  const toast = useToast();
  const canManage = useCan("team.committee.sections");

  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<CommitteeSectionRow | "new" | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<CommitteeSectionRow | null>(null);

  function run(action: () => Promise<ActionResult>, success: string) {
    startTransition(async () => {
      const result = await action();
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(success);
      router.refresh();
    });
  }

  function save(data: FormData) {
    if (!editing) return;
    setSaveError(null);
    startTransition(async () => {
      const result = await (editing === "new" ? createCommitteeSection(data) : updateCommitteeSection(editing.id, data));
      if ("error" in result) {
        setSaveError(result.error);
        return;
      }
      toast.success(t("section.saved"));
      setEditing(null);
      router.refresh();
    });
  }

  const deletingSeats = deleting ? (seatCounts[deleting.id] ?? 0) : 0;

  return (
    <div className="ppl adm-page">
      <TeamHeader
        publicHref="/about/committee"
        title={t("committeeSections.title")}
        description={t("committeeSections.description")}
        breadcrumb={
          <Link href="/admin/team/committee" className="inline-flex items-center gap-2">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t("committeeSections.back")}
          </Link>
        }
      >
        {canManage && (
          <button type="button" className={BTN_PRIMARY} onClick={() => { setSaveError(null); setEditing("new"); }}>
            <FolderPlus size={17} aria-hidden="true" />
            {t("section.add")}
          </button>
        )}
      </TeamHeader>

      <div className="ppl-count">
        <span>{t("sectionCount", { count: sections.length })}</span>
        <span>{t("section.orderNote")}</span>
      </div>

      {sections.length === 0 ? (
        <EmptyState title={t("section.emptyTitle")} description={t("committeeSections.emptyHint")} />
      ) : (
        <ul className="team-list">
          {sections.map((section, index) => (
            <SectionRow
              key={section.id}
              section={section}
              people={t("memberCount", { count: seatCounts[section.id] ?? 0 })}
              visible={section.is_active}
              canManage={canManage}
              busy={isPending}
              first={index === 0}
              last={index === sections.length - 1}
              onReorder={(direction) => run(() => reorderCommitteeSection(section.id, direction), t("orderSaved"))}
              onToggle={() =>
                run(
                  () => toggleCommitteeSectionActive(section.id, !section.is_active),
                  section.is_active ? t("section.nowHidden") : t("section.nowShown"),
                )
              }
              onEdit={() => { setSaveError(null); setEditing(section); }}
              onDelete={() => setDeleting(section)}
            />
          ))}
        </ul>
      )}

      {editing && (
        <SectionDialog
          initial={editing === "new" ? undefined : editing}
          withLayout
          busy={isPending}
          error={saveError}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title={t("section.deleteTitle", { name: deleting ? names(deleting).main : "" })}
        description={
          deletingSeats > 0
            ? t("committeeSections.deleteBody", { count: deletingSeats })
            : t("section.deleteEmpty")
        }
        confirmLabel={t("section.delete")}
        busyLabel={t("section.deleting")}
        busy={isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const section = deleting;
          setDeleting(null);
          if (!section) return;
          run(() => deleteCommitteeSection(section.id), t("section.deleted"));
        }}
      />
    </div>
  );
}
