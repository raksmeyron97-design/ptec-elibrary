"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronUp } from "lucide-react";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { ConfirmDialog, EmptyState } from "@/components/admin/kit";
import {
  deleteTeamMember, reorderTeamMember, toggleTeamMemberPublished,
  duplicateTeamMember, bulkSetPublished, bulkMoveToSection, bulkDeleteMembers,
} from "../actions";
import type { TeamMemberRow, TeamSection, ActionResult } from "../actions";
import { filterMembers, isFiltering, NO_FILTERS, type MemberFilters } from "./member-filters";
import MemberRow from "./MemberRow";
import { MemberBulkBar, MemberFilterBar } from "./MemberToolbar";
import { useNames } from "./parts";

type Group = { key: string; section: TeamSection | null; members: TeamMemberRow[] };

export default function TeamClient({
  members,
  sections,
}: {
  members: TeamMemberRow[];
  sections: TeamSection[];
}) {
  const t = useTranslations("adminTeam");
  const names = useNames();
  const router = useRouter();
  /* Reading the list is `users: read`; every control that changes it is
     `users: write`, and each server action checks that again. */
  const canManage = useCan("team.manage");
  const [list, setList] = useState(members);
  const [isPending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filters, setFilters] = useState<MemberFilters>(NO_FILTERS);
  const [deleting, setDeleting] = useState<TeamMemberRow | "selected" | null>(null);

  // Keep the local list in step after router.refresh().
  const [prevMembers, setPrevMembers] = useState(members);
  if (prevMembers !== members) {
    setPrevMembers(members);
    setList(members);
  }

  const filtering = isFiltering(filters);
  const filtered = useMemo(() => filterMembers(list, filters), [list, filters]);

  // Sections are headings only in the public order; any other order is one list.
  const grouped = filters.sort === "order";
  const groups: Group[] = grouped
    ? [
        ...sections
          .map((s) => ({ key: s.id, section: s, members: filtered.filter((m) => m.section_id === s.id) }))
          .filter((g) => g.members.length > 0 || !filtering),
        { key: "unsectioned", section: null, members: filtered.filter((m) => !m.section_id) },
      ].filter((g) => g.section || g.members.length > 0)
    : [{ key: "flat", section: null, members: filtered }];

  function runAction(id: string | null, action: () => Promise<ActionResult>, onSuccess?: () => void) {
    setError(null);
    setBusyId(id);
    startTransition(async () => {
      const result = await action();
      setBusyId(null);
      if ("error" in result) {
        setError(result.error);
      } else {
        onSuccess?.();
        router.refresh();
      }
    });
  }

  function handleTogglePublish(id: string, next: boolean) {
    setList((prev) => prev.map((m) => (m.id === id ? { ...m, is_published: next } : m)));
    setError(null);
    startTransition(async () => {
      const result = await toggleTeamMemberPublished(id, next);
      if ("error" in result) {
        setList((prev) => prev.map((m) => (m.id === id ? { ...m, is_published: !next } : m)));
        setError(result.error);
      }
    });
  }

  function handleReorder(id: string, direction: "up" | "down", sectionMembers: TeamMemberRow[]) {
    setError(null);
    const index = sectionMembers.findIndex((m) => m.id === id);
    const neighbour = sectionMembers[direction === "up" ? index - 1 : index + 1];
    if (!neighbour) return;
    startTransition(async () => {
      await reorderTeamMember(id, direction);
      setList((prev) => {
        const next = [...prev];
        const a = next.findIndex((m) => m.id === id);
        const b = next.findIndex((m) => m.id === neighbour.id);
        if (a === -1 || b === -1) return prev;
        [next[a], next[b]] = [next[b], next[a]];
        return next;
      });
    });
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  const allSelected = filtered.length > 0 && filtered.every((m) => selected.has(m.id));
  const runBulk = (action: () => Promise<ActionResult>) => runAction(null, action, () => setSelected(new Set()));

  function confirmDelete() {
    const target = deleting;
    setDeleting(null);
    if (!target) return;
    if (target === "selected") runBulk(() => bulkDeleteMembers([...selected]));
    else runAction(target.id, () => deleteTeamMember(target.id));
  }

  if (list.length === 0) {
    return <EmptyState title={t("empty.title")} description={canManage ? t("empty.hint") : undefined} />;
  }

  return (
    <div>
      <MemberFilterBar filters={filters} sections={sections} onChange={(patch) => setFilters((prev) => ({ ...prev, ...patch }))} />

      <div className="ppl-count">
        {canManage && (
          <label className="ppl-check">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={() => setSelected(allSelected ? new Set() : new Set(filtered.map((m) => m.id)))}
            />
            {t("bulk.all")}
          </label>
        )}
        <span aria-live="polite">{t("memberCount", { count: filtered.length })}</span>
        {filtering && (
          <button type="button" className="adm-link" onClick={() => setFilters({ ...NO_FILTERS, sort: filters.sort })}>
            {t("filters.reset")}
          </button>
        )}
      </div>

      {error && (
        <div role="alert" className="af-note af-note--bad team-error">
          {error}{" "}
          <button type="button" className="adm-link" onClick={() => setError(null)}>{t("dismiss")}</button>
        </div>
      )}

      {canManage && selected.size > 0 && (
        <MemberBulkBar
          count={selected.size}
          busy={isPending}
          sections={sections}
          onPublish={(next) => runBulk(() => bulkSetPublished([...selected], next))}
          onMove={(sectionId) => runBulk(() => bulkMoveToSection([...selected], sectionId))}
          onDelete={() => setDeleting("selected")}
          onClear={() => setSelected(new Set())}
        />
      )}

      {filtered.length === 0 ? (
        <EmptyState title={t("noMatch.title")} description={t("noMatch.hint")} />
      ) : (
        groups.map(({ key, section, members: rows }) => {
          const heading = section ? names(section) : null;
          const open = !grouped || !collapsed[key];
          return (
            <section key={key} className="team-group" aria-label={grouped ? undefined : t("tabs.members")}>
              {grouped && (
                <h2 className="team-group-head">
                  <button type="button" aria-expanded={open} onClick={() => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }))}>
                    <b lang={heading?.mainLang}>{heading ? heading.main : t("noSection")}</b>
                    {heading?.other && <span lang={heading.otherLang}>{heading.other}</span>}
                    <i>{t("memberCount", { count: rows.length })}</i>
                    {section?.is_active === false && <span className="adm-word adm-word--wait">{t("hiddenSection")}</span>}
                    <ChevronUp aria-hidden="true" />
                  </button>
                </h2>
              )}
              {open && rows.length === 0 && <p className="team-none">{t("noneInSection")}</p>}
              {open && rows.length > 0 && (
                <ul>
                  {rows.map((member, index) => (
                    <MemberRow
                      key={member.id}
                      member={member}
                      canManage={canManage}
                      place={grouped && !filtering ? { first: index === 0, last: index === rows.length - 1 } : null}
                      isBusy={busyId === member.id}
                      isPending={isPending}
                      isSelected={selected.has(member.id)}
                      onSelect={() => toggleSelect(member.id)}
                      onDelete={() => setDeleting(member)}
                      onDuplicate={() => runAction(member.id, () => duplicateTeamMember(member.id))}
                      onTogglePublish={() => handleTogglePublish(member.id, !member.is_published)}
                      onReorder={(direction) => handleReorder(member.id, direction, rows)}
                    />
                  ))}
                </ul>
              )}
            </section>
          );
        })
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={
          deleting === "selected"
            ? t("delete.manyTitle", { count: selected.size })
            : t("delete.title", { name: deleting ? names(deleting).main : "" })
        }
        description={t("delete.body")}
        hint={t("delete.hint")}
        confirmLabel={t("delete.confirm")}
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
