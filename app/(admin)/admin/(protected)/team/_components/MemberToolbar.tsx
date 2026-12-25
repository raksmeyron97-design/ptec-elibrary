"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Eye, EyeOff, Search, Trash2, X } from "lucide-react";
import { Pick } from "@/components/admin/users/parts";
import type { TeamSection } from "../actions";
import type { GapFilter, MemberFilters as Filters, SortKey, StatusFilter } from "./member-filters";
import { useNames } from "./parts";

const GAPS: GapFilter[] = ["all", "no-photo", "no-bio", "no-en", "no-km"];
const STATUSES: StatusFilter[] = ["all", "published", "draft"];
const SORTS: SortKey[] = ["order", "name", "updated", "section"];

export function MemberFilterBar({
  filters,
  sections,
  onChange,
}: {
  filters: Filters;
  sections: TeamSection[];
  onChange: (patch: Partial<Filters>) => void;
}) {
  const t = useTranslations("adminTeam.filters");
  const names = useNames();
  return (
    <div className="ppl-tools">
      <div className="adm-find">
        <Search aria-hidden="true" />
        <input
          type="text"
          role="searchbox"
          inputMode="search"
          autoComplete="off"
          value={filters.query}
          onChange={(e) => onChange({ query: e.target.value })}
          placeholder={t("search")}
          aria-label={t("search")}
        />
        {filters.query && (
          <button type="button" className="ppl-clear" onClick={() => onChange({ query: "" })} aria-label={t("clearSearch")}>
            <X aria-hidden="true" />
          </button>
        )}
      </div>
      <Pick
        name="section"
        label={t("section")}
        value={filters.section}
        onChange={(section) => onChange({ section })}
        options={[
          { value: "all", label: t("allSections") },
          ...sections.map((s) => ({ value: s.id, label: names(s).main })),
          { value: "unsectioned", label: t("noSection") },
        ]}
      />
      <Pick
        name="status"
        label={t("status")}
        value={filters.status}
        onChange={(v) => onChange({ status: v as StatusFilter })}
        options={STATUSES.map((value) => ({ value, label: t(`statuses.${value}`) }))}
      />
      <Pick
        name="gap"
        label={t("gap")}
        value={filters.gap}
        onChange={(v) => onChange({ gap: v as GapFilter })}
        options={GAPS.map((value) => ({ value, label: t(`gaps.${value}`) }))}
      />
      <Pick
        name="sort"
        label={t("sort")}
        value={filters.sort}
        onChange={(v) => onChange({ sort: v as SortKey })}
        options={SORTS.map((value) => ({ value, label: t(`sorts.${value}`) }))}
      />
    </div>
  );
}

/** What is ticked, and what to do with it. */
export function MemberBulkBar({
  count,
  busy,
  sections,
  onPublish,
  onMove,
  onDelete,
  onClear,
}: {
  count: number;
  busy: boolean;
  sections: TeamSection[];
  onPublish: (next: boolean) => void;
  onMove: (sectionId: string | null) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  const t = useTranslations("adminTeam.bulk");
  const names = useNames();
  const [target, setTarget] = useState("");
  return (
    <div role="toolbar" aria-label={t("label")} className="ppl-chosen">
      <b aria-live="polite">{t("selected", { count })}</b>
      <button type="button" className="adm-link" disabled={busy} onClick={() => onPublish(true)}>
        <Eye aria-hidden="true" /> {t("show")}
      </button>
      <button type="button" className="adm-link" disabled={busy} onClick={() => onPublish(false)}>
        <EyeOff aria-hidden="true" /> {t("hide")}
      </button>
      <div className="team-move">
        <Pick
          name="move"
          label={t("move")}
          value={target}
          onChange={setTarget}
          options={[
            { value: "", label: t("move") },
            ...sections.map((s) => ({ value: s.id, label: names(s).main })),
            { value: "__none__", label: t("noSection") },
          ]}
        />
        {target && (
          <button type="button" className="adm-link" disabled={busy} onClick={() => onMove(target === "__none__" ? null : target)}>
            {t("moveNow")}
          </button>
        )}
      </div>
      <button type="button" className="adm-link ppl-danger" disabled={busy} onClick={onDelete}>
        <Trash2 aria-hidden="true" /> {t("delete")}
      </button>
      <button type="button" className="adm-link" onClick={onClear}>{t("clear")}</button>
    </div>
  );
}
