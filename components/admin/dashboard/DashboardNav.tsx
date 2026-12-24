"use client";

import {
  createContext,
  useContext,
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ListFilter, Loader2, X } from "lucide-react";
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

const hrefFor = (filters: DashboardFilters) => {
  const qs = serializeDashboardFilters(filters);
  return qs ? `/admin?${qs}` : "/admin";
};

/** A plain left click; anything else (new tab, middle click) is the browser's. */
const isPlainClick = (e: React.MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

type NavState = {
  /** What the controls show. They answer at once; the page catches up. */
  shown: DashboardFilters;
  isPending: boolean;
  go: (next: DashboardFilters, scroll?: boolean) => void;
};

const NavContext = createContext<NavState | null>(null);

function useDashboardNav(): NavState {
  const value = useContext(NavContext);
  if (!value) throw new Error("DashboardNav parts must be inside <DashboardNav>");
  return value;
}

/**
 * The state shared by the period controls in the band, the tabs below it and
 * the page body. It all lives in the URL (?view&range&from&to&compare&type
 * &dept&lang), so any dashboard state can be bookmarked and shared.
 *
 * The page is `force-dynamic`: a click is followed by a server render. The
 * state here is optimistic, so the control flips at once and the body dims
 * until the new numbers arrive.
 */
export default function DashboardNav({ filters, children }: { filters: DashboardFilters; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [shown, applyOptimistic] = useOptimistic(filters);

  const go = (next: DashboardFilters, scroll = false) => {
    startTransition(() => {
      applyOptimistic(next);
      // `push`, not `replace`: a tab, a period or a department is a deliberate
      // decision, and Back is how people undo one.
      const qs = serializeDashboardFilters(next);
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll });
    });
  };

  return <NavContext.Provider value={{ shown, isPending, go }}>{children}</NavContext.Provider>;
}

/** Period, filters and export, in the band. */
export function DashboardTools({ departments, exportHref }: { departments: string[]; exportHref: string }) {
  const t = useTranslations("adminDashboard.toolbar");
  const { shown, go } = useDashboardNav();

  return (
    <>
      <div role="group" aria-label={t("rangeLabel")} className="dash-ranges">
        {RANGE_PRESETS.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={shown.range === r}
            onClick={() => go({ ...shown, range: r, from: undefined, to: undefined })}
            className="dash-tool"
          >
            {t(`range.${r}`)}
          </button>
        ))}
      </div>
      <Filters departments={departments} />
      <ExportMenu href={exportHref} buttonClassName="dash-tool" />
    </>
  );
}

function Filters({ departments }: { departments: string[] }) {
  const t = useTranslations("adminDashboard.toolbar");
  const { shown, go } = useDashboardNav();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState(shown.from ?? "");
  const [to, setTo] = useState(shown.to ?? "");
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // An open select inside the panel takes its own Escape first.
      if (e.key !== "Escape" || e.defaultPrevented) return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  const today = YMD_FORMAT.format(new Date());
  const datesValid = Boolean(from && to && from <= to && from <= today);
  const count = activeFilterCount(shown) + (shown.range === "custom" ? 1 : 0);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className="dash-tool"
      >
        <ListFilter aria-hidden="true" />
        {t("filters")}
        {count > 0 && <span className="dash-tool-count">{count}</span>}
      </button>

      {open && (
        <div role="dialog" aria-label={t("filters")} className="dash-pop dash-filters">
          <div className="dash-field-pair">
            <label className="dash-field">
              {t("from")}
              <input type="date" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} />
            </label>
            <label className="dash-field">
              {t("to")}
              <input type="date" value={to} min={from || undefined} max={today} onChange={(e) => setTo(e.target.value)} />
            </label>
            <button
              type="button"
              disabled={!datesValid}
              onClick={() => go({ ...shown, range: "custom", from, to })}
              className="dash-solid col-span-2"
            >
              {t("applyDates")}
            </button>
          </div>

          <div className="dash-field">
            {t("contentType")}
            <SearchableSelect
              name="type"
              value={shown.type}
              onChange={(v) => go({ ...shown, type: v as ContentTypeFilter })}
              ariaLabel={t("contentType")}
              chevron="down"
              options={TYPES.map((v) => ({ value: v, label: t(`type.${v}`) }))}
            />
          </div>
          <div className="dash-field">
            {t("department")}
            <SearchableSelect
              name="dept"
              value={shown.dept ?? ""}
              onChange={(v) => go({ ...shown, dept: v || null })}
              ariaLabel={t("department")}
              placeholder={t("allDepartments")}
              chevron="down"
              options={[{ value: "", label: t("allDepartments") }, ...departments.map((d) => ({ value: d, label: d }))]}
            />
          </div>
          <div className="dash-field">
            {t("language")}
            <SearchableSelect
              name="lang"
              value={shown.contentLanguage}
              onChange={(v) => go({ ...shown, contentLanguage: v as LanguageFilter })}
              ariaLabel={t("language")}
              chevron="down"
              options={LANGS.map((v) => ({ value: v, label: t(`lang.${v}`) }))}
            />
          </div>
          <label className="dash-check">
            <input
              type="checkbox"
              checked={shown.compare}
              onChange={() => go({ ...shown, compare: !shown.compare })}
            />
            {t("compare")}
          </label>
          <p className="dash-pop-note">
            {t("timezoneNote")} {shown.compare && t("compareNote")}
          </p>
          <div className="dash-pop-foot">
            {activeFilterCount(shown) > 0 && (
              <button
                type="button"
                onClick={() => go({ ...shown, type: "all", dept: null, contentLanguage: "all" })}
                className="dash-link"
              >
                {t("clearFilters")}
              </button>
            )}
            <button type="button" onClick={close} className="dash-link">
              {t("done")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The five views. They stay at the top of the page while it scrolls. */
export function DashboardTabs({ showSystem }: { showSystem: boolean }) {
  const t = useTranslations("adminDashboard.tabs");
  const tBar = useTranslations("adminDashboard.toolbar");
  const { shown, isPending, go } = useDashboardNav();
  const railRef = useRef<HTMLElement>(null);
  const views = DASHBOARD_VIEWS.filter((v) => v !== "system" || showSystem);

  // On a phone the row scrolls sideways; keep the current tab in sight.
  useEffect(() => {
    const rail = railRef.current;
    const tab = rail?.querySelector<HTMLElement>("[aria-current]");
    if (!rail || !tab || rail.scrollWidth <= rail.clientWidth) return;
    rail.scrollTo({ left: tab.offsetLeft - (rail.clientWidth - tab.offsetWidth) / 2 });
  }, [shown.view]);

  return (
    <nav ref={railRef} aria-label={t("ariaLabel")} className="dash-tabs">
      {views.map((view) => (
        <Link
          key={view}
          href={hrefFor({ ...shown, view })}
          aria-current={view === shown.view ? "page" : undefined}
          className="dash-navtab"
          onClick={(e) => {
            if (!isPlainClick(e)) return;
            e.preventDefault();
            if (view !== shown.view) go({ ...shown, view }, true);
          }}
        >
          {t(view)}
          {isPending && view === shown.view && (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span className="sr-only">{tBar("updating")}</span>
            </>
          )}
        </Link>
      ))}
    </nav>
  );
}

/** Everything under the tabs: what is filtered, then the view itself. */
export function DashboardBody({ children }: { children: ReactNode }) {
  const t = useTranslations("adminDashboard.toolbar");
  const { shown, isPending, go } = useDashboardNav();

  const chosen: { key: string; label: string; without: DashboardFilters }[] = [];
  if (shown.range === "custom" && shown.from && shown.to) {
    chosen.push({
      key: "dates",
      label: `${shown.from} – ${shown.to}`,
      without: { ...shown, range: "30d", from: undefined, to: undefined },
    });
  }
  if (shown.type !== "all") {
    chosen.push({ key: "type", label: t(`type.${shown.type}`), without: { ...shown, type: "all" } });
  }
  if (shown.dept) chosen.push({ key: "dept", label: shown.dept, without: { ...shown, dept: null } });
  if (shown.contentLanguage !== "all") {
    chosen.push({
      key: "lang",
      label: t(`lang.${shown.contentLanguage}`),
      without: { ...shown, contentLanguage: "all" },
    });
  }

  return (
    <>
      {chosen.length > 0 && (
        <div className="dash-chosen">
          <span>{t("activeFilters")}</span>
          {chosen.map((c) => (
            <button key={c.key} type="button" onClick={() => go(c.without)}>
              <span dir="auto">{c.label}</span>
              <X aria-hidden="true" />
              <span className="sr-only">{t("removeFilter")}</span>
            </button>
          ))}
        </div>
      )}
      <div className="dash-body" aria-busy={isPending}>
        {children}
      </div>
    </>
  );
}

/** Reads every number on the page again. */
export function RefreshButton() {
  const t = useTranslations("adminDashboard.toolbar");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  return (
    <button type="button" disabled={isPending} onClick={() => startTransition(() => router.refresh())} className="dash-link">
      {isPending ? t("updating") : t("refresh")}
    </button>
  );
}
