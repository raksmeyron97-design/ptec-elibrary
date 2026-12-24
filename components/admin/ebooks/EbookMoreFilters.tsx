"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { SlidersHorizontal } from "lucide-react";
import { isSet, type EbookFilterOptions, type EbookFiltersValue } from "@/components/admin/ebooks/EbookFilters";
import { languageLabel } from "@/components/admin/ebooks/language-label";
import { usePresence } from "@/components/admin/shell/usePresence";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import {
  EBOOK_COVER_STATUS_OPTIONS,
  EBOOK_FEATURED_OPTIONS,
  EBOOK_FILE_STATUS_OPTIONS,
  EBOOK_QUALITY_OPTIONS,
  EBOOK_VERIFICATION_OPTIONS,
  type EbookOption,
} from "@/lib/admin/ebooks-shared";
import { withUpdatedParams } from "@/lib/admin/ebooks-url";

const KEYS = ["category", "year", "language", "fileStatus", "coverStatus", "verification", "featured", "quality"] as const;
type Key = (typeof KEYS)[number];
type Draft = Record<Key, string>;

const EMPTY = Object.fromEntries(KEYS.map((key) => [key, ""])) as Draft;
const draftOf = (value: EbookFiltersValue) => Object.fromEntries(KEYS.map((key) => [key, value[key]])) as Draft;

/** The eight filters used less often. They apply together, so one trip to the
 *  server answers all of them. */
export default function EbookMoreFilters({ value, options }: { value: EbookFiltersValue; options: EbookFilterOptions }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("adminEbooks.filters");
  const tFile = useTranslations("adminEbooks.fileStatus");
  const tCover = useTranslations("adminEbooks.coverStatus");
  const tQuality = useTranslations("adminEbooks.quality");
  const tVerification = useTranslations("adminEbooks.verification");
  const tFeatured = useTranslations("adminEbooks.featuredFilter");
  const tLanguage = useTranslations("adminEbooks.languages");
  const id = useId();
  const [open, setOpen] = useState(false);
  const { mounted, state } = usePresence(open);
  const [draft, setDraft] = useState<Draft>(() => draftOf(value));
  const openerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLFormElement>(null);

  function close() {
    setOpen(false);
    openerRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => panelRef.current?.querySelector("button")?.focus(), 0);
    function onKeyDown(e: KeyboardEvent) {
      // An open list inside the panel takes Escape for itself.
      if (e.key === "Escape" && !e.defaultPrevented) close();
    }
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node;
      if (!panelRef.current?.contains(target) && !openerRef.current?.contains(target)) setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    close();
    const updates = Object.fromEntries(KEYS.map((key) => [key, isSet(draft[key]) ? draft[key] : null]));
    router.push(withUpdatedParams(searchParams, updates), { scroll: false });
  }

  const languages = options.languages.map((o) => ({ value: o.value, label: languageLabel(o.label, tLanguage) }));
  const fields: { key: Key; label: string; any: string; options: EbookOption[] }[] = [
    { key: "category", label: t("category"), any: t("allCategories"), options: options.categories },
    { key: "year", label: t("year"), any: t("allYears"), options: options.years },
    { key: "language", label: t("language"), any: t("allLanguages"), options: languages },
    { key: "fileStatus", label: t("fileStatusLabel"), any: t("anyFileStatus"), options: EBOOK_FILE_STATUS_OPTIONS.map((v) => ({ value: v, label: tFile(v) })) },
    { key: "coverStatus", label: t("coverStatusLabel"), any: t("anyCoverStatus"), options: EBOOK_COVER_STATUS_OPTIONS.map((v) => ({ value: v, label: tCover(v) })) },
    { key: "verification", label: t("verificationLabel"), any: t("anyVerification"), options: EBOOK_VERIFICATION_OPTIONS.map((v) => ({ value: v, label: tVerification(v) })) },
    { key: "featured", label: t("featuredLabel"), any: t("anyFeatured"), options: EBOOK_FEATURED_OPTIONS.map((v) => ({ value: v, label: tFeatured(v) })) },
    { key: "quality", label: t("metadataQuality"), any: t("anyQuality"), options: EBOOK_QUALITY_OPTIONS.map((v) => ({ value: v, label: tQuality(v) })) },
  ];
  const activeCount = KEYS.filter((key) => isSet(value[key])).length;

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        className="adm-link ebk-more-open"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        onClick={() => {
          if (open) return close();
          setDraft(draftOf(value));
          setOpen(true);
        }}
      >
        <SlidersHorizontal aria-hidden="true" />
        {activeCount > 0 ? t("moreFiltersCount", { count: activeCount }) : t("moreFilters")}
      </button>
      {mounted && (
        <div className="ebk-sheet" data-state={state} inert={!open}>
          <div className="ebk-sheet-dim" onClick={close} aria-hidden="true" />
          <form ref={panelRef} id={`${id}-panel`} role="dialog" aria-label={t("moreFilters")} className="ebk-more" onSubmit={submit}>
            <div className="ebk-more-fields">
              {fields.map((field) => (
                <div key={field.key}>
                  <div className="adm-meta">{field.label}</div>
                  <SearchableSelect
                    name={`${field.key}-filter`}
                    ariaLabel={field.label}
                    chevron="down"
                    searchPlaceholder={t("findOption")}
                    searchLabel={t("findOption")}
                    noResultsText={t("noOption")}
                    value={draft[field.key] || "all"}
                    onChange={(next) => setDraft((prev) => ({ ...prev, [field.key]: next === "all" ? "" : next }))}
                    options={[{ value: "all", label: field.any }, ...field.options]}
                  />
                </div>
              ))}
            </div>
            <div className="ebk-more-foot">
              <button type="button" className="adm-link" onClick={() => setDraft(EMPTY)}>
                {t("clearThese")}
              </button>
              <button type="submit" className="adm-btn adm-btn--main">
                {t("apply")}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
