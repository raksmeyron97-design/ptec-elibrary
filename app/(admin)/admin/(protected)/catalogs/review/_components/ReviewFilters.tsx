"use client";

import { useTranslations } from "next-intl";
import SearchField from "@/components/admin/kit/SearchField";
import {
  ASSIGNEE_FILTERS,
  DEFAULT_REVIEW_QUERY,
  REVIEW_SORTS,
  STATUS_FILTERS,
  type ReviewQuery,
} from "@/lib/catalogs/review";
import { REVIEW_TASK_IDS } from "@/lib/catalogs/review-tasks";
import Picker from "../../_components/Picker";
import { useUrlFilters } from "../../_components/useUrlFilters";

/** Search and the four lists over a queue, and how many records they leave. */
export default function ReviewFilters({ query, count }: { query: ReviewQuery; count: string }) {
  const t = useTranslations("adminCatalog.review");
  const tu = useTranslations("adminCatalog.ui");
  const { pending, text, setText, set, clear } = useUrlFilters();
  // The end-of-queue message belongs to the list that was finished, not to the next one.
  const change = (key: "status" | "assignee" | "sort", value: string) =>
    set({ [key]: value === DEFAULT_REVIEW_QUERY[key] ? null : value, done: null });
  const filtered =
    !!query.q ||
    !!query.task ||
    (["status", "assignee", "sort"] as const).some((key) => query[key] !== DEFAULT_REVIEW_QUERY[key]);

  return (
    <div className="cat-toolbar" data-pending={pending || undefined}>
      <div className="cat-tools cat-tools--review">
        <SearchField value={text} onChange={setText} placeholder={t("search")} />
        <Picker
          name="status"
          label={t("filterStatus")}
          value={query.status}
          onChange={(v) => change("status", v)}
          options={STATUS_FILTERS.map((s) => ({ value: s, label: t(`filter.status.${s}`) }))}
        />
        <Picker
          name="assignee"
          label={t("filterAssignee")}
          value={query.assignee}
          onChange={(v) => change("assignee", v)}
          options={ASSIGNEE_FILTERS.map((a) => ({ value: a, label: t(`filter.assignee.${a}`) }))}
        />
        <Picker
          name="task"
          label={t("filterTask")}
          value={query.task ?? ""}
          onChange={(v) => set({ task: v, done: null })}
          options={[{ value: "", label: t("filter.task.any") }, ...REVIEW_TASK_IDS.map((id) => ({ value: id, label: t(`task.${id}`) }))]}
        />
        <Picker
          name="sort"
          label={t("filterOrder")}
          value={query.sort}
          onChange={(v) => change("sort", v)}
          options={REVIEW_SORTS.map((s) => ({ value: s, label: t(`filter.sort.${s}`) }))}
        />
      </div>
      <p className="cat-count">
        <span role="status">{count}</span>
        {filtered && (
          <button type="button" className="adm-link" onClick={() => clear(["language"])}>
            {tu("clearFilters")}
          </button>
        )}
      </p>
    </div>
  );
}
