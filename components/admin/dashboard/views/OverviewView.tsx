import { getTranslations } from "next-intl/server";
import {
  getOverviewData,
  getRecentAdminActivity,
  type HealthPulseData,
  type AdminActivityEntry,
  type ContentType,
} from "@/lib/admin/intelligence";
import { getActionCenterOnce, getCollectionPulseOnce, getHealthPulseOnce } from "@/lib/admin/overview-cache";
import type { CollectionCounts, ScheduledItem } from "@/lib/admin/collection-pulse";
import { weekdayRhythm } from "@/lib/admin/overview-library";
import type { DashboardFilters, DashboardMetric } from "@/lib/admin/dashboard-shared";
import type { EngagementChartVersion } from "@/lib/admin/analytics-flags";
import { serializeDashboardFilters } from "@/lib/admin/dashboard-shared";
import { MetricSelectionProvider } from "../MetricSelection";
import ExecutivePulse from "../ExecutivePulse";
import NeedsAttentionPanel from "../NeedsAttentionPanel";
import EngagementChart from "../EngagementChart";
import EngagementPathways from "../EngagementPathways";
import PublishingCalendar from "../PublishingCalendar";
import RecentlyAddedPanel from "../RecentlyAddedPanel";
import ReaderRequestsPanel from "../ReaderRequestsPanel";
import MostReadTable from "../MostReadTable";
import ReadingRhythmPanel from "../ReadingRhythmPanel";
import SearchOpportunityPanel from "../SearchOpportunityPanel";
import AutomatedInsightsPanel from "../AutomatedInsightsPanel";
import RecentAdminActivity from "../RecentAdminActivity";
import DataFreshnessBar from "../DataFreshnessBar";
import HealthCard from "../HealthCard";
import TabbedPanels from "../TabbedPanels";

/**
 * What the viewer may open, decided by the page from the route registry and
 * handed down, so no panel ever links to (or reads) something its viewer
 * could not open.
 */
export type OverviewAccess = {
  requests: boolean;
  /** Which scheduled types the viewer may see in "Coming up". */
  scheduled: Record<ScheduledItem["type"], boolean>;
  /** Which record types link to their edit page. */
  editable: Partial<Record<ContentType, boolean>>;
  tileHrefs: Partial<Record<keyof CollectionCounts, string>>;
  addBookHref: string | null;
  allBooksHref: string | null;
  requestsHref: string;
};

/**
 * The Overview. The wide column answers "what did readers do?", the narrow one
 * beside it "what should I do?":
 *
 *   1. The four measures and their chart | Needs attention
 *   2. Most read                         | Publishing calendar
 *   3. Lists: added, asked for, searched | Insights
 *   4. Engagement rates                  | Busiest days
 *
 * What the library holds stands above the tabs (see the page). Every
 * supporting read may fail on its own and degrades its own section, never the
 * page. `MetricSelectionProvider` is the only client state at this level: it
 * keeps the measures and the chart on the same metric.
 */
export default async function OverviewView({
  filters,
  metric,
  canSeeAudit,
  chartVersion,
  access,
}: {
  filters: DashboardFilters;
  metric: DashboardMetric;
  canSeeAudit: boolean;
  chartVersion: EngagementChartVersion;
  access: OverviewAccess;
}) {
  const [t, tLib, data, actions, health, activity, pulse] = await Promise.all([
    getTranslations("adminDashboard"),
    getTranslations("adminDashboard.library"),
    getOverviewData(filters),
    getActionCenterOnce(filters),
    // Supporting probes must not take the page down with them.
    getHealthPulseOnce(filters).catch((): HealthPulseData | null => null),
    canSeeAudit ? getRecentAdminActivity().catch((): AdminActivityEntry[] => []) : Promise.resolve([]),
    getCollectionPulseOnce(access),
  ]);

  const rangeLabel = filters.range === "custom" ? data.rangeLabel : t(`rangeLabel.${filters.range}`);
  const periodTitle =
    filters.range === "custom" ? data.rangeLabel : tLib("period.title", { range: filters.range });
  const link = (view: DashboardFilters["view"], extra?: string) => {
    const s = serializeDashboardFilters({ ...filters, view });
    const qs = [s, extra].filter(Boolean).join("&");
    return qs ? `/admin?${qs}` : "/admin";
  };
  // Hourly buckets (Today) have no weekday to speak of.
  const rhythm = data.granularity === "day" ? weekdayRhythm(data.engagement.series.views) : null;
  const scheduledAllowed = Object.values(access.scheduled).some(Boolean);

  const lists = [
    {
      key: "recent",
      label: tLib("recent.title"),
      panel: (
        <RecentlyAddedPanel
          rows={data.recentlyAdded}
          editable={access.editable}
          addHref={access.addBookHref}
          allHref={access.allBooksHref}
          generatedAt={data.generatedAt}
        />
      ),
    },
    ...(access.requests
      ? [
          {
            key: "requests",
            label: tLib("requests.title"),
            panel: (
              <ReaderRequestsPanel data={pulse.requests} href={access.requestsHref} generatedAt={data.generatedAt} />
            ),
          },
        ]
      : []),
    {
      key: "opportunities",
      label: t("opportunities.title"),
      panel: (
        <SearchOpportunityPanel
          opportunities={data.searchOpportunities}
          rangeLabel={rangeLabel}
          searchHref={link("search")}
        />
      ),
    },
    ...(canSeeAudit
      ? [
          {
            key: "activity",
            label: t("activity.title"),
            panel: <RecentAdminActivity entries={activity} logsHref="/admin/logs" generatedAt={data.generatedAt} />,
          },
        ]
      : []),
  ];

  return (
    <MetricSelectionProvider initialMetric={metric}>
      <div className="dash-view">
        <div className="dash-row dash-row--aside">
          <div className="dash-sec">
            <ExecutivePulse
              data={data}
              health={health}
              actions={actions.items}
              filters={filters}
              rangeLabel={rangeLabel}
            />
            <EngagementChart
              version={chartVersion}
              series={data.engagement.series}
              prevSeries={data.engagement.prevSeries}
              annotations={data.engagement.annotations}
              granularity={data.granularity}
              compare={filters.compare}
              filters={filters}
              generatedAt={data.generatedAt}
            />
          </div>
          <NeedsAttentionPanel data={actions} health={health && <HealthCard pulse={health} />} />
        </div>

        <div className="dash-row dash-row--aside">
          <MostReadTable
            rows={data.topContent}
            periodTitle={periodTitle}
            reportHref={link("content")}
            editable={access.editable}
          />
          <PublishingCalendar
            publishing={data.publishing}
            scheduled={pulse.scheduled}
            scheduledAllowed={scheduledAllowed}
            editable={access.editable}
          />
        </div>

        <div className="dash-row dash-row--aside">
          <TabbedPanels label={tLib("lists")} tabs={lists} />
          <AutomatedInsightsPanel insights={data.insights} emptyHint={t("insights.emptyHint")} />
        </div>

        <div className="dash-row dash-row--aside">
          <EngagementPathways
            volumes={data.discovery.volumes}
            prevVolumes={data.discovery.prevVolumes}
            rates={data.discovery.rates}
            prevRates={data.discovery.prevRates}
            compare={filters.compare}
            conversion={data.kpis.conversion}
          />
          <ReadingRhythmPanel rhythm={rhythm} />
        </div>

        <DataFreshnessBar
          generatedAt={data.generatedAt}
          notes={[t("kpi.internalExcluded"), t("states.timezoneNote")]}
        />
      </div>
    </MetricSelectionProvider>
  );
}
