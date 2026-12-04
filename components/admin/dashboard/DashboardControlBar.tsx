"use client";

import { useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, Check, ChevronDown, ListFilter, Loader2, RotateCw, X } from "lucide-react";
import { useTranslations } from "next-intl";
import ExportMenu from "@/components/admin/ExportMenu";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import {
  activeFilterCount,
  serializeDashboardFilters,
  DASHBOARD_VIEWS,
  type ContentTypeFilter,
  type DashboardFilters,
  type DashboardRange,
  type DashboardView,
  type LanguageFilter,
} from "@/lib/admin/dashboard-shared";

const RANGE_PRESETS: Exclude<DashboardRange, "custom">[] = ["today", "7d", "30d", "90d"];
const TYPES: ContentTypeFilter[] = ["all", "book", "research_report", "publication", "post"];
const LANGS: LanguageFilter[] = ["all", "en", "km"];

/** Built once: an Intl formatter is expensive and this one never varies. */
const YMD_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Phnom_Penh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function todayYmd(): string {
  return YMD_FORMAT.format(new Date());
}

const hrefFor = (filters: DashboardFilters) => {
  const qs = serializeDashboardFilters(filters);
  return qs ? `/admin?${qs}` : "/admin";
};

/** A plain left click — anything else (new tab, middle click) is the browser's. */
const isPlainClick = (e: React.MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/**
 * The dashboard's navigation bar: the view tabs on the left, the period and
 * filters on the right, on ONE slim row that pins to the top of the content
 * area while the page scrolls.
 *
 * Three things it does that the previous bar did not:
 *
 *  - It pins FLUSH with the top of the scroll area. `position: sticky` resolves
 *    against the scroll container's content box, and <main> has 24px of
 *    vertical padding, so `top: 0` pinned the bar 24px down and every card
 *    scrolled visibly through the gap above it. `.dash-navbar` offsets by that
 *    padding (see app/admin.css).
 *  - It is one row. The range presets, the compare toggle and the custom dates
 *    used to sit on the bar itself — five buttons and a checkbox — which forced
 *    a second row below 1536px. They now live behind one Period button that
 *    names the current period, and the tabs carry no icons.
 *  - A tab switch answers immediately. The page is `force-dynamic`, so a click
 *    is followed by a server render; the active underline used to stay on the
 *    OLD tab for that whole wait. The tab state is optimistic now: the
 *    underline slides to the clicked tab at once and the tab shows a spinner
 *    until the new view arrives.
 *
 * All state lives in the URL (?view&range&from&to&compare&type&dept&lang), so
 * any dashboard view is bookmarkable and shareable between administrators.
 */
export default function DashboardControlBar({
  filters,
  active,
  showSystem,
  departments,
  exportHref,
}: {
  filters: DashboardFilters;
  active: DashboardView;
  showSystem: boolean;
  departments: string[];
  exportHref: string;
}) {
  const t = useTranslations("adminDashboard.toolbar");
  const tTabs = useTranslations("adminDashboard.tabs");
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [panel, setPanel] = useState<"none" | "date" | "filters">("none");
  const [from, setFrom] = useState(filters.from ?? "");
  const [to, setTo] = useState(filters.to ?? "");
  const [stuck, setStuck] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const dateBtnRef = useRef<HTMLButtonElement>(null);
  const filterBtnRef = useRef<HTMLButtonElement>(null);
  const tabListRef = useRef<HTMLUListElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ start: false, end: false });
  const [ink, setInk] = useState<{ x: number; w: number; ready: boolean }>({ x: 0, w: 0, ready: false });

  /**
   * What the CONTROLS show, which is not always what the page has rendered:
   * they flip at once, and the spinner reports that the page behind them is
   * catching up. The view tab rides on the same optimistic state.
   */
  const [shown, applyOptimistic] = useOptimistic(filters);

  const go = (next: DashboardFilters, scroll: boolean) => {
    startTransition(() => {
      applyOptimistic(next);
      // `push`, not `replace`: a view, range or department is a deliberate
      // decision, and Back is how people undo one.
      const qs = serializeDashboardFilters(next);
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll });
    });
  };
  const apply = (next: DashboardFilters) => go(next, false);

  // Escape closes the open panel and returns focus to the control that opened
  // it; an outside click just closes it.
  useEffect(() => {
    if (panel === "none") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const opener = panel === "date" ? dateBtnRef.current : filterBtnRef.current;
      setPanel("none");
      opener?.focus();
    };
    const onPointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (dateBtnRef.current?.contains(target) || filterBtnRef.current?.contains(target)) return;
      setPanel("none");
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [panel]);

  // Pinned or not: a sentinel just above the bar leaves the scroll area at the
  // moment the bar sticks. Only then does the bar take a surface and a shadow —
  // at rest it is part of the page, not a slab floating over it.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const root = sentinel.closest("main");
    const observer = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting), {
      root,
      threshold: 0,
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // Which edges of the tab rail have tabs beyond them (for the edge fades).
  function updateMore() {
    const rail = railRef.current;
    if (!rail) return;
    const start = rail.scrollLeft > 1;
    const end = rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 1;
    setMore((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }

  // The active-tab underline is ONE element that moves, rather than an
  // underline per tab that appears and disappears.
  const views = DASHBOARD_VIEWS.filter((v) => v !== "system" || showSystem);
  const shownView: DashboardView = views.includes(shown.view) ? shown.view : active;
  useLayoutEffect(() => {
    const list = tabListRef.current;
    if (!list) return;
    const measure = () => {
      // The LABEL, not the link: the underline sits under the words. Its
      // offsetParent is the positioned <ul>, which the underline lives in.
      const label = list.querySelector<HTMLElement>(`[data-view="${shownView}"] [data-tab-label]`);
      if (!label) return;
      setInk((prev) => ({ x: label.offsetLeft, w: label.offsetWidth, ready: prev.ready || prev.w > 0 }));
    };
    measure();
    const tab = list.querySelector<HTMLElement>(`[data-view="${shownView}"]`);
    // Keep the active tab in view when the rail scrolls sideways (phones).
    const rail = list.parentElement;
    if (tab && rail && rail.scrollWidth > rail.clientWidth) {
      const left = tab.offsetLeft - 16;
      const right = tab.offsetLeft + tab.offsetWidth + 16 - rail.clientWidth;
      if (rail.scrollLeft > left) rail.scrollTo({ left, behavior: "smooth" });
      else if (rail.scrollLeft < right) rail.scrollTo({ left: right, behavior: "smooth" });
    }
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      measure();
      updateMore();
    });
    ro.observe(list);
    if (rail) ro.observe(rail);
    return () => ro.disconnect();
  }, [shownView]);

  const max = todayYmd();
  const customValid = Boolean(from && to && from <= to && from <= max);
  const activeCount = activeFilterCount(shown);

  /** Removable chips for every non-default audience filter. */
  const chips: { key: string; label: string; clear: DashboardFilters }[] = [];
  if (shown.type !== "all") {
    chips.push({ key: "type", label: t(`type.${shown.type}`), clear: { ...shown, type: "all" } });
  }
  if (shown.dept) {
    chips.push({ key: "dept", label: shown.dept, clear: { ...shown, dept: null } });
  }
  if (shown.contentLanguage !== "all") {
    chips.push({ key: "lang", label: t(`lang.${shown.contentLanguage}`), clear: { ...shown, contentLanguage: "all" } });
  }

  const rangeLabel =
    shown.range === "custom" && shown.from && shown.to
      ? `${shown.from} → ${shown.to}`
      : t(`range.${shown.range}`);

  const selectClass =
    "h-10 w-full min-w-[150px] cursor-pointer rounded-lg border border-divider bg-bg-surface px-2.5 text-sm font-medium text-text-body [--focus-ring-offset:1px]";

  return (
    <>
      {/* `-mb-px` cancels both its own height and the parent's space-y gap
          (a `:where()` rule, so any utility outranks it): the sentinel must
          not move the bar. */}
      <div ref={sentinelRef} aria-hidden="true" className="-mb-px h-px" />
      <div className="dash-navbar" data-stuck={stuck || undefined}>
        <div className="dash-navbar-row">
          {/* ── View tabs ── */}
          <nav
            ref={railRef}
            aria-label={tTabs("ariaLabel")}
            className="dash-navtabs"
            data-more-start={more.start || undefined}
            data-more-end={more.end || undefined}
            onScroll={updateMore}
          >
            <ul ref={tabListRef} className="relative flex min-w-max">
              {views.map((view) => {
                const next = { ...filters, view };
                const isCurrent = view === shownView;
                const loading = isPending && isCurrent && view !== active;
                return (
                  <li key={view}>
                    <Link
                      href={hrefFor(next)}
                      data-view={view}
                      aria-current={isCurrent ? "page" : undefined}
                      className="dash-navtab"
                      onClick={(e) => {
                        if (!isPlainClick(e)) return;
                        e.preventDefault();
                        if (view === shownView) return;
                        setPanel("none");
                        go({ ...shown, view }, true);
                      }}
                    >
                      <span data-tab-label>{tTabs(view)}</span>
                      {loading && (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin opacity-70" aria-hidden="true" />
                          <span className="sr-only">{t("updating")}</span>
                        </>
                      )}
                    </Link>
                  </li>
                );
              })}
              <li
                aria-hidden="true"
                className="dash-navtab-ink"
                data-ready={ink.ready || undefined}
                style={{ transform: `translateX(${ink.x}px)`, width: ink.w }}
              />
            </ul>
          </nav>

          {/* ── Period · compare · filters · utilities ── */}
          <div className="dash-navbar-tools">
            <button
              ref={dateBtnRef}
              type="button"
              aria-expanded={panel === "date"}
              aria-haspopup="dialog"
              onClick={() => setPanel((p) => (p === "date" ? "none" : "date"))}
              className="dash-navbtn dash-navbtn--field"
            >
              <CalendarDays className="h-3.5 w-3.5 text-[var(--dash-ink-3)]" aria-hidden="true" />
              <span className="sr-only">{t("rangeLabel")}: </span>
              <span className="tabular-nums">{rangeLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 text-[var(--dash-ink-3)]" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-pressed={shown.compare}
              title={t("compare")}
              onClick={() => apply({ ...shown, compare: !shown.compare })}
              className="dash-navbtn dash-navbtn--toggle"
            >
              <span className="dash-switch" aria-hidden="true" />
              {t("compareShort")}
            </button>

            <button
              ref={filterBtnRef}
              type="button"
              aria-expanded={panel === "filters"}
              aria-haspopup="dialog"
              onClick={() => setPanel((p) => (p === "filters" ? "none" : "filters"))}
              data-active={activeCount > 0 || undefined}
              className="dash-navbtn"
            >
              <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
              {t("filters")}
              {activeCount > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[11px] font-bold tabular-nums text-white">
                  {activeCount}
                </span>
              )}
            </button>

            <span className="mx-0.5 h-5 w-px bg-[var(--dash-line)]" aria-hidden="true" />

            <button
              type="button"
              onClick={() => startTransition(() => router.refresh())}
              className="dash-navbtn dash-navbtn--icon"
              title={t("refresh")}
            >
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="sr-only">{isPending ? t("updating") : t("refresh")}</span>
            </button>
            <ExportMenu href={exportHref} buttonClassName="dash-navbtn" />
          </div>
        </div>

        {/* ── Active filter chips (only when something is filtered) ── */}
        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pb-2">
            <span className="text-xs font-medium text-text-muted">{t("activeFilters")}:</span>
            {chips.map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => apply(c.clear)}
                className="flex h-6 cursor-pointer items-center gap-1 rounded-md border border-[var(--dash-line)] bg-bg-surface ps-2 pe-1.5 text-xs font-semibold text-text-body transition-colors hover:border-brand/40 hover:text-brand"
              >
                <span className="max-w-[160px] dash-truncate" dir="auto">
                  {c.label}
                </span>
                <X className="h-3 w-3" aria-hidden="true" />
                <span className="sr-only">{t("removeFilter")}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => apply({ ...shown, type: "all", dept: null, contentLanguage: "all" })}
              className="cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-semibold text-text-muted hover:text-brand"
            >
              {t("clearFilters")}
            </button>
          </div>
        )}

        {/* ── Popovers: period / filters ──
             Anchored under the bar's right edge, OVER the page rather than
             pushing it down; a bottom sheet on phones (app/admin.css). */}
        {panel !== "none" && (
          <div
            ref={panelRef}
            role="dialog"
            aria-label={panel === "date" ? t("rangeLabel") : t("filters")}
            className={`dash-navpop ${panel === "date" ? "w-[320px]" : "w-[min(560px,calc(100vw-2rem))]"}`}
          >
            {panel === "date" ? (
              <div className="flex flex-col gap-3">
                <div role="group" aria-label={t("rangeLabel")} className="grid grid-cols-2 gap-1.5">
                  {RANGE_PRESETS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={shown.range === r}
                      className="dash-choice"
                      onClick={() => {
                        setPanel("none");
                        dateBtnRef.current?.focus();
                        apply({ ...shown, range: r, from: undefined, to: undefined });
                      }}
                    >
                      {t(`range.${r}`)}
                      {shown.range === r && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    </button>
                  ))}
                </div>

                <div className="border-t border-[var(--dash-line-subtle)] pt-3">
                  <p className="mb-2 text-xs font-semibold text-text-heading">{t("range.custom")}</p>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
                      {t("from")}
                      <input
                        type="date"
                        value={from}
                        max={to || max}
                        onChange={(e) => setFrom(e.target.value)}
                        className="h-9 rounded-lg border border-divider bg-bg-surface px-2 text-sm text-text-body [--focus-ring-offset:1px]"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
                      {t("to")}
                      <input
                        type="date"
                        value={to}
                        min={from || undefined}
                        max={max}
                        onChange={(e) => setTo(e.target.value)}
                        className="h-9 rounded-lg border border-divider bg-bg-surface px-2 text-sm text-text-body [--focus-ring-offset:1px]"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={!customValid || isPending}
                    onClick={() => {
                      apply({ ...shown, range: "custom", from, to });
                      setPanel("none");
                      dateBtnRef.current?.focus();
                    }}
                    className="mt-2 flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    {t("apply")}
                  </button>
                </div>
                <p className="text-xs leading-[18px] text-text-muted">
                  {t("timezoneNote")}
                  {shown.compare && <span className="ms-1">{t("compareNote")}</span>}
                </p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
                  {t("contentType")}
                  <select
                    value={shown.type}
                    onChange={(e) => apply({ ...shown, type: e.target.value as ContentTypeFilter })}
                    className={selectClass}
                  >
                    {TYPES.map((v) => (
                      <option key={v} value={v}>
                        {t(`type.${v}`)}
                      </option>
                    ))}
                  </select>
                </label>
                {/* Departments are a long, bilingual list, so this one gets the
                    searchable widget rather than a native <select>. Not wrapped
                    in a <label>: the trigger is a button, named via ariaLabel. */}
                <div className="flex flex-col gap-1 text-xs font-medium text-text-muted">
                  <span>{t("department")}</span>
                  <SearchableSelect
                    name="dept"
                    value={shown.dept ?? ""}
                    onChange={(v) => apply({ ...shown, dept: v || null })}
                    ariaLabel={t("department")}
                    placeholder={t("allDepartments")}
                    options={[
                      { value: "", label: t("allDepartments") },
                      ...departments.map((d) => ({ value: d, label: d })),
                    ]}
                  />
                </div>
                <label className="flex flex-col gap-1 text-xs font-medium text-text-muted">
                  {t("language")}
                  <select
                    value={shown.contentLanguage}
                    onChange={(e) => apply({ ...shown, contentLanguage: e.target.value as LanguageFilter })}
                    className={selectClass}
                  >
                    {LANGS.map((v) => (
                      <option key={v} value={v}>
                        {t(`lang.${v}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center justify-between gap-2 sm:col-span-3">
                  <p className="text-xs text-text-muted">{t("filterScope", { range: rangeLabel })}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setPanel("none");
                      filterBtnRef.current?.focus();
                    }}
                    className="cursor-pointer rounded-lg border border-divider px-3 py-1.5 text-xs font-semibold text-text-body transition-colors hover:bg-paper"
                  >
                    {t("done")}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
