"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { SlidersHorizontal } from "lucide-react";
import Pick from "@/components/admin/content/Pick";
import Popup from "@/components/admin/content/Popup";
import { useUrlSearch } from "@/components/admin/ebooks/useUrlSearch";
import { SearchField } from "@/components/admin/kit";
import { BTN_PRIMARY, BTN_QUIET, FIELD_FULL_CLASS, FIELD_GRID_CLASS, Field, FormSelect } from "@/components/admin/kit/form";
import { withUpdatedParams } from "@/lib/admin/posts-url";
import { CATEGORIES, SORT_OPTIONS, type PostAuthorOption } from "@/lib/admin/posts-shared";

const DATE_RANGES = ["all", "today", "7d", "30d", "custom"] as const;
const FORM_ID = "post-more-filters";

export type PostFiltersValue = {
  q: string;
  category: string;
  dateRange: string;
  dateFrom: string;
  dateTo: string;
  authorId: string;
  minViews: string;
  maxViews: string;
  sort: string;
};

/** Search, category, time and order apply at once; the rest is in a popup. */
export default function PostFilters({ value, authors }: { value: PostFiltersValue; authors: PostAuthorOption[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("adminPosts.filters");
  const tTools = useTranslations("adminPosts.toolbar");
  const tCategory = useTranslations("adminPosts.categories");
  const tSort = useTranslations("adminPosts.sort");
  const tDate = useTranslations("adminPosts.dateRange");
  const [moreOpen, setMoreOpen] = useState(false);

  const go = (updates: Record<string, string | null>) => router.push(withUpdatedParams(searchParams, updates), { scroll: false });
  const [query, setQuery] = useUrlSearch(value.q, (q) => go({ q: q || null }));
  const set = (key: string, next: string) => go({ [key]: next === "all" ? null : next });
  const extra = [value.authorId, value.minViews, value.maxViews, value.dateRange === "custom" ? "x" : ""].filter(Boolean).length;

  return (
    <div className="adm-tools ct-tools">
      <SearchField value={query} onChange={setQuery} placeholder={tTools("searchPlaceholder")} />
      <Pick
        name="category-filter"
        label={t("byCategory")}
        value={value.category || "all"}
        onChange={(v) => set("category", v)}
        options={[{ value: "all", label: t("allCategories") }, ...CATEGORIES.map((c) => ({ value: c, label: tCategory(c) }))]}
      />
      <Pick
        name="date-filter"
        label={t("byDate")}
        value={value.dateRange || "all"}
        onChange={(v) => (v === "custom" ? setMoreOpen(true) : go({ dateRange: v === "all" ? null : v, dateFrom: null, dateTo: null }))}
        options={DATE_RANGES.map((k) => ({ value: k, label: tDate(k) }))}
      />
      <Pick
        name="sort-filter"
        label={t("sortPosts")}
        value={value.sort || "newest"}
        onChange={(v) => set("sort", v)}
        options={SORT_OPTIONS.map((s) => ({ value: s, label: tSort(s) }))}
      />
      <button type="button" className="ct-more" data-on={extra || undefined} aria-haspopup="dialog" onClick={() => setMoreOpen(true)}>
        <SlidersHorizontal aria-hidden="true" />
        {extra ? t("moreFiltersCount", { count: extra }) : t("moreFilters")}
      </button>
      <Popup
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={t("moreFilters")}
        size="s"
        foot={
          <>
            <button type="reset" form={FORM_ID} className={BTN_QUIET}>
              {t("clearThese")}
            </button>
            <button type="submit" form={FORM_ID} className={BTN_PRIMARY}>
              {t("apply")}
            </button>
          </>
        }
      >
        <MoreFields
          value={value}
          authors={authors}
          onApply={(updates) => {
            setMoreOpen(false);
            go(updates);
          }}
        />
      </Popup>
    </div>
  );
}

function MoreFields({ value, authors, onApply }: { value: PostFiltersValue; authors: PostAuthorOption[]; onApply: (updates: Record<string, string | null>) => void }) {
  const t = useTranslations("adminPosts.filters");
  const [draft, setDraft] = useState({
    authorId: value.authorId,
    dateFrom: value.dateFrom,
    dateTo: value.dateTo,
    minViews: value.minViews,
    maxViews: value.maxViews,
  });
  const patch = (next: Partial<typeof draft>) => setDraft((prev) => ({ ...prev, ...next }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const custom = Boolean(draft.dateFrom || draft.dateTo);
    onApply({
      authorId: draft.authorId || null,
      minViews: draft.minViews || null,
      maxViews: draft.maxViews || null,
      dateFrom: draft.dateFrom || null,
      dateTo: draft.dateTo || null,
      // Dates count only as a custom range; without them that range means nothing.
      ...(custom ? { dateRange: "custom" } : value.dateRange === "custom" ? { dateRange: null } : {}),
    });
  }

  return (
    <form
      id={FORM_ID}
      onSubmit={submit}
      onReset={(e) => {
        e.preventDefault();
        setDraft({ authorId: "", dateFrom: "", dateTo: "", minViews: "", maxViews: "" });
      }}
      className={FIELD_GRID_CLASS}
    >
      <FormSelect
        name=""
        label={t("author")}
        className={FIELD_FULL_CLASS}
        value={draft.authorId}
        onChange={(authorId) => patch({ authorId })}
        options={[{ value: "", label: t("anyAuthor") }, ...authors.map((a) => ({ value: a.id, label: a.name }))]}
      />
      <Field label={t("from")}>{(p) => <input {...p} type="date" value={draft.dateFrom} onChange={(e) => patch({ dateFrom: e.target.value })} />}</Field>
      <Field label={t("to")}>{(p) => <input {...p} type="date" value={draft.dateTo} onChange={(e) => patch({ dateTo: e.target.value })} />}</Field>
      <Field label={t("minViews")}>
        {(p) => <input {...p} type="number" min={0} value={draft.minViews} placeholder="0" onChange={(e) => patch({ minViews: e.target.value })} />}
      </Field>
      <Field label={t("maxViews")}>
        {(p) => <input {...p} type="number" min={0} value={draft.maxViews} placeholder={t("any")} onChange={(e) => patch({ maxViews: e.target.value })} />}
      </Field>
    </form>
  );
}
