"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, UserPlus } from "lucide-react";

import { useCan } from "@/components/admin/access/AdminCapabilities";
import { ConfirmDialog, EmptyState, useToast } from "@/components/admin/kit";
import { BTN_PRIMARY } from "@/components/admin/kit/form";
import { Figures } from "@/components/admin/users/parts";
import type { TeamCounts } from "../../_components/counts";
import { TeamHeader, TeamTabs } from "../../_components/TeamHeader";
import { useNames } from "../../_components/parts";
import {
  addCommitteeMember,
  removeCommitteeMember,
  reorderCommitteeMember,
  toggleCommitteeMemberPublished,
  updateCommitteeMember,
  type ActionResult,
  type CommitteeCandidate,
  type CommitteeMemberRow,
  type CommitteeSectionRow,
} from "../actions";
import SeatDialog, { type SeatDraft } from "./SeatDialog";
import SeatRow from "./SeatRow";

function toFormData(draft: SeatDraft, teamMemberId?: string): FormData {
  const data = new FormData();
  if (teamMemberId) data.set("team_member_id", teamMemberId);
  data.set("committee_section_id", draft.committee_section_id);
  data.set("role_km", draft.role_km);
  data.set("role_en", draft.role_en);
  data.set("responsibility_km", draft.responsibility_km);
  data.set("responsibility_en", draft.responsibility_en);
  data.set("display_order", draft.display_order);
  data.set("is_published", draft.is_published ? "true" : "false");
  return data;
}

/**
 * The committee as an editor works with it: grouped by section, in the order
 * the public page uses, with the person's own record visible but never edited
 * from here.
 *
 * There is on purpose no second way to create a person. Adding searches the
 * people who already exist; when someone is missing it leads to the form for a
 * new team member.
 */
export default function CommitteeClient({
  seats,
  sections,
  candidates,
  counts,
  loadError,
}: {
  seats: CommitteeMemberRow[];
  sections: CommitteeSectionRow[];
  candidates: CommitteeCandidate[];
  counts: TeamCounts;
  loadError: string | null;
}) {
  const t = useTranslations("adminTeam");
  const names = useNames();
  const router = useRouter();
  const toast = useToast();
  /* `users: write`. A read-only viewer keeps the whole list and none of the
     controls that change it; every action checks the same policy again. */
  const canManage = useCan("team.committee.manage");
  const canManageSections = useCan("team.committee.sections");

  const [isPending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ seat: CommitteeMemberRow | null } | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<CommitteeMemberRow | null>(null);

  const groups: { key: string; section: CommitteeSectionRow | null; seats: CommitteeMemberRow[] }[] = sections.map(
    (section) => ({ key: section.id, section, seats: seats.filter((s) => s.committee_section_id === section.id) }),
  );
  const loose = seats.filter((s) => !s.committee_section_id);
  if (loose.length > 0) groups.push({ key: "none", section: null, seats: loose });

  const shown = seats.filter((s) => s.is_published).length;
  const nameOf = (seat: CommitteeMemberRow | null) => (seat?.person ? names(seat.person).main : t("seat.gone"));

  function run(id: string | null, action: () => Promise<ActionResult>, success: string) {
    setBusyId(id);
    startTransition(async () => {
      const result = await action();
      setBusyId(null);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(success);
      router.refresh();
    });
  }

  function open(seat: CommitteeMemberRow | null) {
    setSaveError(null);
    setDialog({ seat });
  }

  function save(draft: SeatDraft, teamMemberId: string | null) {
    const seat = dialog?.seat;
    setSaveError(null);
    startTransition(async () => {
      const result = await (seat
        ? updateCommitteeMember(seat.id, toFormData(draft))
        : addCommitteeMember(toFormData(draft, teamMemberId!)));
      if ("error" in result) {
        setSaveError(result.error);
        return;
      }
      toast.success(seat ? t("seat.saved") : t("seat.added"));
      setDialog(null);
      router.refresh();
    });
  }

  const addButton = canManage && (
    <button type="button" className={BTN_PRIMARY} onClick={() => open(null)}>
      <UserPlus size={17} aria-hidden="true" />
      {t("seat.add")}
    </button>
  );

  return (
    <div className="ppl adm-page">
      <TeamHeader publicHref="/about/committee" description={t("committee.description")}>{addButton}</TeamHeader>
      <Figures
        label={t("figures.label")}
        items={[
          { key: "all", value: seats.length, label: t("committee.members"), note: t("figures.sections", { count: sections.length }) },
          { key: "public", value: shown, label: t("committee.public"), note: t("figures.drafts", { count: seats.length - shown }) },
          { key: "role", value: seats.filter((s) => !s.role_km && !s.role_en).length, label: t("committee.noRole"), note: t("committee.noRoleNote") },
        ]}
      />
      <TeamTabs current="committee" counts={{ ...counts, committee: seats.length }} />

      {canManageSections && (
        <div className="ppl-count">
          <Link href="/admin/team/committee/sections" className="adm-link">
            {t("committeeSections.open")}
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      )}

      {loadError && (
        <div role="alert" className="af-note af-note--bad team-error">
          <div className="af-note-title">{t("loadFailed")}</div>
          <div>{loadError}</div>
        </div>
      )}

      {seats.length === 0 && !loadError ? (
        <EmptyState
          title={t("committee.emptyTitle")}
          description={canManage ? t("committee.emptyHint") : undefined}
        />
      ) : (
        groups.map(({ key, section, seats: rows }) => {
          const heading = section && names(section);
          return (
            <section key={key} className="team-group">
              <h2 className="team-group-head team-group-head--plain">
                <b lang={heading?.mainLang}>{heading ? heading.main : t("noSection")}</b>
                {heading?.other && <span lang={heading.otherLang}>{heading.other}</span>}
                <i>{t("memberCount", { count: rows.length })}</i>
                {section && !section.is_active && <span className="adm-word adm-word--wait">{t("hiddenSection")}</span>}
              </h2>
              {rows.length === 0 ? (
                <p className="team-none">{t("noneInSection")}</p>
              ) : (
                <ul>
                  {rows.map((seat, index) => (
                    <SeatRow
                      key={seat.id}
                      seat={seat}
                      first={index === 0}
                      last={index === rows.length - 1}
                      canManage={canManage}
                      busy={busyId === seat.id}
                      isPending={isPending}
                      onEdit={() => open(seat)}
                      onRemove={() => setRemoving(seat)}
                      onTogglePublish={() =>
                        run(
                          seat.id,
                          () => toggleCommitteeMemberPublished(seat.id, !seat.is_published),
                          seat.is_published ? t("seat.nowHidden") : t("seat.nowShown"),
                        )
                      }
                      onReorder={(direction) =>
                        run(seat.id, () => reorderCommitteeMember(seat.id, direction), t("orderSaved"))
                      }
                    />
                  ))}
                </ul>
              )}
            </section>
          );
        })
      )}

      {dialog && (
        <SeatDialog
          seat={dialog.seat}
          sections={sections}
          candidates={candidates.filter((c) => !c.onCommittee)}
          busy={isPending}
          error={saveError}
          onClose={() => setDialog(null)}
          onSubmit={save}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        tone="danger"
        title={t("seat.removeTitle", { name: nameOf(removing) })}
        description={t("seat.removeBody")}
        confirmLabel={t("seat.remove")}
        busy={isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const seat = removing;
          setRemoving(null);
          if (!seat) return;
          run(seat.id, () => removeCommitteeMember(seat.id), t("seat.removed"));
        }}
      />
    </div>
  );
}
