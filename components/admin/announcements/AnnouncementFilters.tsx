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
import { withUpdatedParams } from "@/lib/admin/announcements-url";
import { AUDIENCE_TYPES, PRIORITIES, SORT_OPTIONS, type AnnouncementFiltersValue } from "@/lib/admin/announcements/shared";

const FORM_ID = "announcement-more-filters";

/** Search, place, priority and order apply at once; the rest is in a popup. */
export default function AnnouncementFilters({ value, creators }: { value: AnnouncementFiltersValue; creators: { id: string; name: string }[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("adminAnnouncements.filters");
  const tSort = useTranslations("adminAnnouncements.sort");
  const [moreOpen, setMoreOpen] = useState(false);

  const go = (updates: Record<string, string | null>) => router.push(withUpdatedParams(searchParams, updates), { scroll: false });
  const [query, setQuery] = useUrlSearch(value.q, (q) => go({ q: q || null }));
  const set = (key: string, next: string) => go({ [key]: next === "all" ? null : next });
  const extra = [value.audience !== "all", value.creatorId, value.langComplete !== "all", value.dateFrom || value.dateTo].filter(Boolean).length;

  return (
    <div className="adm-tools ct-tools">
      <SearchField value={query} onChange={setQuery} placeholder={t("searchPlaceholder")} />
      <Pick
        name="channel-filter"
        label={t("byChannel")}
        value={value.channel || "all"}
        onChange={(v) => set("channel", v)}
        options={[
          { value: "all", label: t("allChannels") },
          { value: "in_app", label: t("channelInApp") },
          { value: "banner", label: t("channelBanner") },
          { value: "push", label: t("channelPush") },
        ]}
      />
      <Pick
        name="priority-filter"
        label={t("byPriority")}
        value={value.priority || "all"}
        onChange={(v) => set("priority", v)}
        options={[{ value: "all", label: t("allPriorities") }, ...PRIORITIES.map((p) => ({ value: p, label: t(`priority.${p}`) }))]}
      />
      <Pick name="sort-filter" label={t("sortBy")} value={value.sort || "newest"} onChange={(v) => set("sort", v)} options={SORT_OPTIONS.map((s) => ({ value: s, label: tSort(s) }))} />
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
            <button type="reset" form={FORM_ID} className={BTN_QUIET}>{t("clearThese")}</button>
            <button type="submit" form={FORM_ID} className={BTN_PRIMARY}>{t("apply")}</button>
          </>
        }
      >
        <MoreFields
          value={value}
          creators={creators}
          onApply={(updates) => {
            setMoreOpen(false);
            go(updates);
          }}
        />
      </Popup>
    </div>
  );
}

function MoreFields({ value, creators, onApply }: { value: AnnouncementFiltersValue; creators: { id: string; name: string }[]; onApply: (updates: Record<string, string | null>) => void }) {
  const t = useTranslations("adminAnnouncements.filters");
  const [draft, setDraft] = useState({ audience: value.audience, creatorId: value.creatorId, langComplete: value.langComplete, dateFrom: value.dateFrom, dateTo: value.dateTo });
  const patch = (next: Partial<typeof draft>) => setDraft((prev) => ({ ...prev, ...next }));

  return (
    <form
      id={FORM_ID}
      className={FIELD_GRID_CLASS}
      onSubmit={(e) => {
        e.preventDefault();
        onApply({
          audience: draft.audience === "all" ? null : draft.audience,
          creatorId: draft.creatorId || null,
          langComplete: draft.langComplete === "all" ? null : draft.langComplete,
          dateFrom: draft.dateFrom || null,
          dateTo: draft.dateTo || null,
        });
      }}
      onReset={(e) => {
        e.preventDefault();
        setDraft({ audience: "all", creatorId: "", langComplete: "all", dateFrom: "", dateTo: "" });
      }}
    >
      <FormSelect
        name=""
        label={t("byAudience")}
        className={FIELD_FULL_CLASS}
        value={draft.audience}
        onChange={(audience) => patch({ audience })}
        options={[{ value: "all", label: t("allAudiences") }, ...AUDIENCE_TYPES.map((a) => ({ value: a, label: t(`audience.${a}`) }))]}
      />
      <FormSelect
        name=""
        label={t("byCreator")}
        value={draft.creatorId}
        onChange={(creatorId) => patch({ creatorId })}
        options={[{ value: "", label: t("anyCreator") }, ...creators.map((c) => ({ value: c.id, label: c.name }))]}
      />
      <FormSelect
        name=""
        label={t("byLanguage")}
        value={draft.langComplete}
        onChange={(langComplete) => patch({ langComplete })}
        options={[
          { value: "all", label: t("anyLanguage") },
          { value: "both", label: t("bilingualComplete") },
          { value: "en_only", label: t("englishOnly") },
        ]}
      />
      <Field label={t("from")}>{(p) => <input {...p} type="date" value={draft.dateFrom} onChange={(e) => patch({ dateFrom: e.target.value })} />}</Field>
      <Field label={t("to")}>{(p) => <input {...p} type="date" value={draft.dateTo} onChange={(e) => patch({ dateTo: e.target.value })} />}</Field>
    </form>
  );
}
