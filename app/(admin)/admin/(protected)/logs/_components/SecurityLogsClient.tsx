"use client";

// Activity & Security — the admin audit console.
//
// ARCHITECTURE (unchanged, and load-bearing): filter state lives in the URL
// (?range&start&end&tab&resource&status&q&page). Every control writes params
// and navigates, so the SERVER re-runs lib/admin/activity-log.queryActivity and
// the KPI cards, the analytics, the tab badges, the table and the CSV export
// all read the SAME range and filters. That is what fixes the class of bug
// where the cards said 0 while a tab badge said 13. There is exactly one filter
// state, and it is the URL — nothing here keeps a private copy.
//
// The page is three levels, top to bottom: what is happening (KPIs) → what the
// shape of it is (timeline, security, resources) → which events exactly
// (tabs + table) → why this one (drawer). The analytics are not decoration:
// selecting a security row or a resource bar drives the list below it.
//
// This route is under /admin, which is NOT locale-prefixed, so navigation uses
// plain next/navigation and never i18n/navigation (per CLAUDE.md).

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { PageTabs } from "@/components/admin/kit";
import { Figures } from "@/components/admin/insights/parts";
import { dateTimeFormat, numberFormat } from "@/components/admin/dashboard/formatters";
import type { ActivityResult } from "@/lib/admin/activity-log";
import type { ActivityEvent, ActivityTab, EventStatus, RangePreset, ResourceType } from "@/lib/admin/activity-log-shared";
import { exportActivityLogs, type ExportFilterInput } from "../actions";
import ActivityDetailDrawer from "./ActivityDetailDrawer";
import ActivityTable, { type EmptyKind } from "./ActivityTable";
import ActivityTimeline from "./ActivityTimeline";
import LogsFilters, { type FilterChip } from "./LogsFilters";
import LogsHeader, { RANGE_KEY, type ExportState } from "./LogsHeader";
import LogsPagination from "./LogsPagination";
import ResourceActivity from "./ResourceActivity";
import SecurityOverview, { type SecurityDrill } from "./SecurityOverview";
import { createTimeFormatter, formatClock } from "./time";

export type ClientFilters = {
  range: RangePreset;
  tab: ActivityTab;
  resourceType: ResourceType | "all";
  status: EventStatus | "all";
  search: string;
  customStart: string | null;
  customEnd: string | null;
};

export default function SecurityLogsClient({
  result,
  filters,
  canSeePersonal,
  canOpenUserProfile,
}: {
  result: ActivityResult;
  filters: ClientFilters;
  canSeePersonal: boolean;
  /** Whether this viewer may open /admin/users/[id] — resolved from the
   *  registry by the page, never assumed from the role. */
  canOpenUserProfile: boolean;
}) {
  const t = useTranslations("adminLogs");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const [selected, setSelected] = useState<ActivityEvent | null>(null);
  const [exportState, setExportState] = useState<ExportState>("idle");

  // ── URL writer — the single mutation point for filter state ───────────────
  const setParams = useCallback(
    (updates: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value == null || value === "" || value === "all") next.delete(key);
        else next.set(key, value);
      }
      // Any change that is not itself a page change returns to page 1 —
      // otherwise a narrower filter can land you on a page that no longer
      // exists and the table looks empty for the wrong reason.
      if (!("page" in updates)) next.delete("page");
      const query = next.toString();
      startTransition(() => router.push(query ? `${pathname}?${query}` : pathname, { scroll: false }));
    },
    [router, pathname, searchParams],
  );

  const clearAll = useCallback(() => {
    startTransition(() => router.push(pathname, { scroll: false }));
  }, [router, pathname]);

  // Stable, so the open panel keeps its focus when the page re-renders.
  const closeEvent = useCallback(() => setSelected(null), []);
  const refresh = useCallback(() => startTransition(() => router.refresh()), [router]);

  // Debounced search. The input is uncontrolled (defaultValue) so a slow
  // navigation can never yank a character back out from under the typist.
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSearchInput = useCallback((value: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setParams({ q: value || null }), 400);
  }, [setParams]);
  useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current); }, []);

  // ── Export ────────────────────────────────────────────────────────────────
  const exportInput: ExportFilterInput = useMemo(
    () => ({
      range: filters.range,
      tab: filters.tab,
      resourceType: filters.resourceType,
      status: filters.status,
      search: filters.search,
      customStart: filters.customStart,
      customEnd: filters.customEnd,
    }),
    [filters],
  );

  const doExport = useCallback(() => {
    setExportState("busy");
    startTransition(async () => {
      try {
        // The server action re-checks authorization and re-applies the same
        // masking rules as the table — the CSV can never contain a column the
        // caller is not allowed to read on screen.
        const res = await exportActivityLogs(exportInput);
        if (!res.ok) { setExportState(res.error === "empty" ? "empty" : "error"); return; }
        const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = res.filename;
        anchor.click();
        URL.revokeObjectURL(url);
        setExportState("done");
        setTimeout(() => setExportState("idle"), 3000);
      } catch {
        setExportState("error");
      }
    });
  }, [exportInput]);

  // ── Derived labels ────────────────────────────────────────────────────────
  const rangeLabel = useMemo(() => {
    if (filters.range !== "custom") return t(`range.${RANGE_KEY[filters.range]}`);
    const dateOnly = dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
    const start = filters.customStart ? dateOnly.format(new Date(filters.customStart)) : "";
    const end = filters.customEnd ? dateOnly.format(new Date(filters.customEnd)) : "";
    return start && end ? t("range.customApplied", { start, end }) : t("range.custom");
  }, [filters.range, filters.customStart, filters.customEnd, locale, t]);

  // Anchored to the SERVER's query bound, not Date.now() — see ./time.ts.
  const fmt = useMemo(
    () => createTimeFormatter(locale, result.appliedRange.end, t("time.justNow")),
    [locale, result.appliedRange.end, t],
  );
  const updatedAt = useMemo(() => formatClock(result.appliedRange.end), [result.appliedRange.end]);

  // ── Active filter chips ───────────────────────────────────────────────────
  const chips: FilterChip[] = useMemo(() => {
    const out: FilterChip[] = [];
    // The default range is not a "filter" — showing a chip for the state the
    // page opens in would mean it is never unfiltered.
    if (filters.range !== "24h") out.push({ key: "range", label: rangeLabel, clear: { range: null, start: null, end: null } });
    if (filters.tab !== "all") out.push({ key: "tab", label: t(`tabs.${filters.tab}`), clear: { tab: null } });
    if (filters.resourceType !== "all") out.push({ key: "resource", label: t(`resource.${filters.resourceType}`), clear: { resource: null } });
    if (filters.status !== "all") out.push({ key: "status", label: t(`status.${filters.status}`), clear: { status: null } });
    if (filters.search) out.push({ key: "q", label: t("filters.searchChip", { term: filters.search }), clear: { q: null } });
    return out;
  }, [filters, rangeLabel, t]);

  // ── Tabs. Account/Admin appear only when the range actually contains them,
  //    so the rail does not advertise five empty destinations — but a tab the
  //    URL currently selects is always shown, or clearing it becomes
  //    impossible.
  const tabs: ActivityTab[] = useMemo(() => {
    const base: ActivityTab[] = ["all", "downloads", "views", "security"];
    for (const extra of ["account", "admin"] as const) {
      if (result.tabCounts[extra] > 0 || filters.tab === extra) base.push(extra);
    }
    return base;
  }, [result.tabCounts, filters.tab]);

  const emptyKind: EmptyKind = useMemo(() => {
    if (filters.tab === "security" && result.tabCounts.security === 0 && chips.length <= 1) return "secure";
    return chips.length > 0 ? "filtered" : "none";
  }, [filters.tab, result.tabCounts.security, chips.length]);

  // ── Drill-downs: the analytics drive the list ─────────────────────────────
  const onSecurityDrill = useCallback((drill: SecurityDrill) => {
    setParams({ tab: drill.tab, status: drill.status ?? null });
    document.getElementById("logs-activity")?.scrollIntoView({ behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, [setParams]);

  const onResourceDrill = useCallback((resourceType: ResourceType) => {
    setParams({ resource: filters.resourceType === resourceType ? null : resourceType });
  }, [setParams, filters.resourceType]);

  const nf = numberFormat(locale);
  const { summary } = result;
  const figure = (key: "authorizedDownloads" | "pageViews" | "activeReaders", sr: string, value: number, note: string) => ({
    key,
    number: (
      <>
        <span aria-hidden="true">{nf.format(value)}</span>
        <span className="sr-only">{t(`cards.${sr}`, { count: value })}</span>
      </>
    ),
    label: t(`cards.${key}`),
    note: t(`kpi.${note}`),
  });

  return (
    <div className="adm-page ains sec slog" aria-busy={isPending}>
      <LogsHeader
        range={filters.range}
        customStart={filters.customStart}
        customEnd={filters.customEnd}
        rangeLabel={rangeLabel}
        updatedAt={updatedAt}
        pending={isPending}
        exportState={exportState}
        onParams={setParams}
        onRefresh={refresh}
        onExport={doExport}
      />

      {/* No "+12%" here: the query never fetches a period to compare with. */}
      <Figures
        label={t("overview.heading")}
        items={[
          figure("pageViews", "srPageViews", summary.pageViews, "viewsMeaning"),
          figure("authorizedDownloads", "srAuthorizedDownloads", summary.authorizedDownloads, "downloadsMeaning"),
          figure("activeReaders", "srActiveReaders", summary.activeUsers, "readersMeaning"),
          {
            key: "security",
            number: (
              <button
                type="button"
                onClick={() => onSecurityDrill({ tab: "security", status: null })}
                disabled={summary.securityAlerts === 0}
                aria-label={t("cards.srSecurityAlerts", { count: summary.securityAlerts })}
              >
                {nf.format(summary.securityAlerts)}
              </button>
            ),
            label: t("cards.securityAlerts"),
            note: `${t("kpi.securityMeaning")} · ${summary.securityAlerts > 0 ? t("kpi.needsReview") : t("kpi.allClear")}`,
          },
        ]}
      />

      <PageTabs
        label={t("activity.heading")}
        active={filters.tab}
        onSelect={(tab) => setParams({ tab: tab === "all" ? null : tab })}
        format={nf.format}
        tabs={tabs.map((key) => ({ key, label: t(`tabs.${key}`), count: result.tabCounts[key] }))}
      />

      <div className="ains-two">
        <ActivityTimeline
          analytics={result.analytics}
          locale={locale}
          rangeLabel={rangeLabel}
          running={filters.range !== "custom"}
        />
        <div className="ains-side">
          <ResourceActivity rows={result.analytics.byResource} chosen={filters.resourceType} onDrill={onResourceDrill} />
        </div>
      </div>
      <SecurityOverview security={result.analytics.security} onDrill={onSecurityDrill} />

      <section id="logs-activity" className="ains-row scroll-mt-14" aria-labelledby="logs-activity-heading">
        <h2 id="logs-activity-heading" className="ains-h">{t("activity.heading")}</h2>
        <LogsFilters
          resourceType={filters.resourceType}
          status={filters.status}
          search={filters.search}
          chips={chips}
          onParams={setParams}
          onClearAll={clearAll}
          onSearchInput={onSearchInput}
          pending={isPending}
        />
        <ActivityTable events={result.events} emptyKind={emptyKind} onOpen={setSelected} onClearFilters={clearAll} fmt={fmt} />
        <LogsPagination
          page={result.pagination.page}
          pageSize={result.pagination.pageSize}
          total={result.pagination.total}
          totalPages={result.pagination.totalPages}
          onPage={(page) => setParams({ page: page === 0 ? null : String(page) })}
          pending={isPending}
        />
      </section>

      {selected && (
        <ActivityDetailDrawer
          event={selected}
          canSeePersonal={canSeePersonal}
          canOpenUserProfile={canOpenUserProfile}
          onClose={closeEvent}
          fmt={fmt}
        />
      )}
    </div>
  );
}
