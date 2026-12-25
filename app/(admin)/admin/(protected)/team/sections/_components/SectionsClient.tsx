"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FolderPlus, Search } from "lucide-react";
import { EmptyState } from "@/components/admin/kit";
import { BTN_PRIMARY } from "@/components/admin/kit/form";
import {
  createTeamSection, updateTeamSection, deleteTeamSection,
  reorderTeamSection, toggleSectionActive,
} from "../../actions";
import type { TeamSection, ActionResult } from "../../actions";
import type { TeamCounts } from "../../_components/counts";
import SectionDialog from "../../_components/SectionDialog";
import SectionRow from "../../_components/SectionRow";
import { TeamHeader, TeamTabs } from "../../_components/TeamHeader";
import DeleteSectionDialog from "./DeleteSectionDialog";

export default function SectionsClient({
  sections,
  memberCounts,
  counts,
}: {
  sections: TeamSection[];
  memberCounts: Record<string, number>;
  counts: TeamCounts;
}) {
  const t = useTranslations("adminTeam");
  const router = useRouter();
  const [list, setList] = useState(sections);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<TeamSection | "new" | null>(null);
  const [deleting, setDeleting] = useState<TeamSection | null>(null);
  const [query, setQuery] = useState("");

  // Keep the local list in step after router.refresh().
  const [prevSections, setPrevSections] = useState(sections);
  if (prevSections !== sections) {
    setPrevSections(sections);
    setList(sections);
  }

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      q
        ? list.filter((s) =>
            [s.name_en, s.name_km, s.description_en, s.description_km].some((v) => v?.toLowerCase().includes(q)),
          )
        : list,
    [list, q],
  );

  function run(action: () => Promise<ActionResult>, onSuccess?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if ("error" in result) {
        setError(result.error);
      } else {
        onSuccess?.();
        router.refresh();
      }
    });
  }

  function handleReorder(id: string, direction: "up" | "down") {
    setError(null);
    // Optimistic swap, remembered so a refused write can be put back. Showing
    // the move and keeping it after the server declined is what made a
    // silently failed reorder look like a saved one.
    let rollback: TeamSection[] | null = null;
    setList((prev) => {
      const arr = [...prev];
      const idx = arr.findIndex((s) => s.id === id);
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (idx === -1 || swapIdx < 0 || swapIdx >= arr.length) return arr;
      rollback = prev;
      [arr[idx], arr[swapIdx]] = [arr[swapIdx], arr[idx]];
      return arr;
    });
    startTransition(async () => {
      const result = await reorderTeamSection(id, direction);
      if ("error" in result) {
        if (rollback) setList(rollback);
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  const open = (section: TeamSection | "new") => {
    setError(null);
    setEditing(section);
  };

  return (
    <div className="ppl adm-page">
      <TeamHeader publicHref="/about/team">
        <button type="button" className={BTN_PRIMARY} onClick={() => open("new")}>
          <FolderPlus size={17} aria-hidden="true" />
          {t("section.add")}
        </button>
      </TeamHeader>
      <TeamTabs current="sections" counts={{ ...counts, sections: list.length }} />

      {list.length > 3 && (
        <div className="ppl-tools team-find">
          <div className="adm-find">
            <Search aria-hidden="true" />
            <input
              type="text"
              role="searchbox"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("section.search")}
              aria-label={t("section.search")}
            />
          </div>
        </div>
      )}
      <div className="ppl-count">
        <span aria-live="polite">{t("sectionCount", { count: filtered.length })}</span>
        <span>{t("section.orderNote")}</span>
      </div>

      {/* The add and edit popup shows its own refusal. */}
      {error && !editing && <div role="alert" className="af-note af-note--bad team-error">{error}</div>}

      {list.length === 0 ? (
        <EmptyState title={t("section.emptyTitle")} description={t("section.emptyHint")} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={t("section.noMatch", { query: query.trim() })}
          action={<button type="button" className="adm-link" onClick={() => setQuery("")}>{t("filters.clearSearch")}</button>}
        />
      ) : (
        <ul className="team-list">
          {filtered.map((s) => {
            const index = list.findIndex((x) => x.id === s.id);
            return (
              <SectionRow
                key={s.id}
                section={s}
                people={t("memberCount", { count: memberCounts[s.id] ?? 0 })}
                visible={s.is_active !== false}
                canManage
                busy={isPending}
                first={index === 0}
                last={index === list.length - 1}
                canReorder={q === ""}
                onReorder={(direction) => handleReorder(s.id, direction)}
                onToggle={() => run(() => toggleSectionActive(s.id, s.is_active === false))}
                onEdit={() => open(s)}
                onDelete={() => { setError(null); setDeleting(s); }}
              />
            );
          })}
        </ul>
      )}

      {editing && (
        <SectionDialog
          initial={editing === "new" ? undefined : editing}
          busy={isPending}
          error={error}
          onClose={() => { setEditing(null); setError(null); }}
          onSave={(data) =>
            run(
              () => (editing === "new" ? createTeamSection(data) : updateTeamSection(editing.id, data)),
              () => setEditing(null),
            )
          }
        />
      )}
      {deleting && (
        <DeleteSectionDialog
          section={deleting}
          members={memberCounts[deleting.id] ?? 0}
          others={list.filter((s) => s.id !== deleting.id)}
          busy={isPending}
          onClose={() => setDeleting(null)}
          onDelete={(options) => {
            const { id } = deleting;
            startTransition(async () => {
              const result = await deleteTeamSection(id, options);
              setDeleting(null);
              if ("error" in result) setError(result.error);
              else router.refresh();
            });
          }}
        />
      )}
    </div>
  );
}
