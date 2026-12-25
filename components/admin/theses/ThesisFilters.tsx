"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { SlidersHorizontal } from "lucide-react";
import Pick from "@/components/admin/content/Pick";
import Popup from "@/components/admin/content/Popup";
import { useUrlSearch } from "@/components/admin/ebooks/useUrlSearch";
import { SearchField } from "@/components/admin/kit";
import { BTN_PRIMARY, BTN_QUIET, FormSelect } from "@/components/admin/kit/form";
import { withUpdatedParams } from "@/lib/admin/theses-url";
import {
  BACKFILL_OPTIONS,
  FILE_STATUS_OPTIONS,
  METADATA_QUALITY_OPTIONS,
  SORT_OPTIONS,
  UNFINISHED,
  type ThesisProgramOption,
  type ThesisTextOption,
} from "@/lib/admin/theses-shared";

const FORM_ID = "thesis-more-filters";
const EXTRA = ["academicYear", "fileStatus", "metadataQuality", "backfill"] as const;
type Extra = Record<(typeof EXTRA)[number], string>;

export type ThesisFiltersValue = Extra & { q: string; program: string; cohort: string; sort: string };

/** Search, programme, cohort and order apply at once; the rest is in a popup. */
export default function ThesisFilters({
  value,
  programs,
  cohorts,
  academicYears,
}: {
  value: ThesisFiltersValue;
  programs: ThesisProgramOption[];
  cohorts: ThesisTextOption[];
  academicYears: ThesisTextOption[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("adminTheses.filters");
  const tTools = useTranslations("adminTheses.toolbar");
  const tTable = useTranslations("adminTheses.table");
  const tSort = useTranslations("adminTheses.sort");
  const [moreOpen, setMoreOpen] = useState(false);

  const go = (updates: Record<string, string | null>) => router.push(withUpdatedParams(searchParams, updates), { scroll: false });
  const [query, setQuery] = useUrlSearch(value.q, (q) => go({ q: q || null }));
  const set = (key: string, next: string) => go({ [key]: next === "all" ? null : next });
  const extra = EXTRA.filter((key) => value[key] && value[key] !== "all").length;

  return (
    <div className="adm-tools ct-tools">
      <SearchField value={query} onChange={setQuery} placeholder={tTools("searchPlaceholder")} />
      <Pick
        name="program-filter"
        label={t("byProgram")}
        value={value.program || "all"}
        onChange={(v) => set("program", v)}
        options={[{ value: "all", label: t("allPrograms") }, ...programs.map((p) => ({ value: p.code, label: p.label }))]}
      />
      <Pick
        name="cohort-filter"
        label={t("cohort")}
        value={value.cohort || "all"}
        onChange={(v) => set("cohort", v)}
        options={[
          { value: "all", label: t("allCohorts") },
          ...cohorts.map((c) => ({ value: c.value, label: /^\d+$/.test(c.value) ? tTable("cohort", { cohort: c.value }) : c.label })),
        ]}
      />
      <Pick
        name="sort-filter"
        label={t("sortTheses")}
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
          academicYears={academicYears}
          onApply={(updates) => {
            setMoreOpen(false);
            go(updates);
          }}
        />
      </Popup>
    </div>
  );
}

function MoreFields({ value, academicYears, onApply }: { value: Extra; academicYears: ThesisTextOption[]; onApply: (updates: Record<string, string | null>) => void }) {
  const t = useTranslations("adminTheses.filters");
  const tFile = useTranslations("adminTheses.fileStatus");
  const tQuality = useTranslations("adminEbooks.quality");
  const tBackfill = useTranslations("adminTheses.backfill");
  const [draft, setDraft] = useState<Extra>({
    academicYear: value.academicYear,
    fileStatus: value.fileStatus,
    metadataQuality: value.metadataQuality,
    backfill: value.backfill,
  });
  const patch = (next: Partial<Extra>) => setDraft((prev) => ({ ...prev, ...next }));

  return (
    <form
      id={FORM_ID}
      className="grid gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        onApply(Object.fromEntries(EXTRA.map((key) => [key, draft[key] && draft[key] !== "all" ? draft[key] : null])));
      }}
      onReset={(e) => {
        e.preventDefault();
        setDraft({ academicYear: "", fileStatus: "", metadataQuality: "", backfill: "" });
      }}
    >
      <FormSelect
        name=""
        label={t("academicYear")}
        value={draft.academicYear}
        onChange={(academicYear) => patch({ academicYear })}
        options={[{ value: "", label: t("allYears") }, ...academicYears]}
      />
      <FormSelect
        name=""
        label={t("fileStatusLabel")}
        value={draft.fileStatus}
        onChange={(fileStatus) => patch({ fileStatus })}
        options={[{ value: "", label: t("anyFileStatus") }, ...FILE_STATUS_OPTIONS.map((f) => ({ value: f, label: tFile(f) }))]}
      />
      <FormSelect
        name=""
        label={t("metadataQuality")}
        value={draft.metadataQuality}
        onChange={(metadataQuality) => patch({ metadataQuality })}
        options={[
          { value: "", label: t("anyQuality") },
          { value: UNFINISHED, label: t("unfinished") },
          ...METADATA_QUALITY_OPTIONS.map((q) => ({ value: q as string, label: tQuality(q) })),
        ]}
      />
      <FormSelect
        name=""
        label={t("backfillLabel")}
        hint={t("backfillHint")}
        value={draft.backfill}
        onChange={(backfill) => patch({ backfill })}
        options={[{ value: "", label: t("anyBackfill") }, ...BACKFILL_OPTIONS.map((b) => ({ value: b, label: tBackfill(b) }))]}
      />
    </form>
  );
}
