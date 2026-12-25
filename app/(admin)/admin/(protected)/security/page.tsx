import Link from "next/link";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { BarList, Figures, SectionHead } from "@/components/admin/insights/parts";
import TimelineChart from "@/components/admin/insights/TimelineChart";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import {
  countLiveIncidents,
  getActiveBlocks,
  getSecurityOverview,
  type PostureLevel,
  type SecurityOverview,
} from "@/lib/admin/security-console";
import ActiveBlocks from "./_components/ActiveBlocks";
import Watched from "./_components/Watched";
import { one, SecurityFrame, securityWords, ServiceList, SeverityWord, StatusWord, type SearchParams } from "./_components/security-ui";

// Live operational data about attacks in progress: never prerender, never cache.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminSecurityConsole.meta");
  return { title: `${t("console")} - PTEC Library`, robots: { index: false, follow: false } };
}

const WINDOW_HOURS = 24;
const INCIDENTS = "/admin/security/incidents";
const EVENTS = "/admin/security/events";

/**
 * /admin/security: the incident console.
 *
 * Ordered by what a responder needs first: the numbers, whether anything is
 * wrong and why, what is open, then the shape of the day, then what the
 * monitoring itself is doing. Investigation lives one click away in the
 * incident list and the event list.
 *
 * It runs NO detection. Detection happens out of band in
 * /api/cron/security-scan, so opening this page can never send an alert.
 */
export default async function SecurityConsolePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireRouteAccess("security.console");
  const [t, locale, params] = await Promise.all([getTranslations("adminSecurityConsole"), getLocale(), searchParams]);
  const frame = { title: t("title"), lead: t("lead", { hours: WINDOW_HOURS }) };

  if (one(params, "view") === "watched") {
    return (
      <SecurityFrame {...frame} tab="watched" open={await countLiveIncidents()}>
        <Watched />
      </SecurityFrame>
    );
  }

  let overview: SecurityOverview | null = null;
  let loadError: string | null = null;
  try {
    overview = await getSecurityOverview(WINDOW_HOURS);
  } catch (e) {
    loadError = e instanceof Error ? e.message : "Unknown error";
  }
  if (!overview) {
    return (
      <SecurityFrame {...frame} tab="overview">
        <div className="ains-note ains-note--bad" role="alert">
          <p>{t("loadError")}</p>
          <p className="adm-meta">{loadError}</p>
        </div>
      </SecurityFrame>
    );
  }

  const blocks = await getActiveBlocks();
  const tBlocks = await getTranslations("adminSecurity.blocks");
  const tChart = await getTranslations("adminSecurity.chart");
  const { number, when, duration, named } = securityWords(t, locale);
  const { deliveries } = overview.monitoring;
  const hour = dateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
  const most = Math.max(...overview.threatBreakdown.map((row) => row.count), 1);
  const line = (incident: SecurityOverview["openIncidents"][number]) =>
    t("openList.line", { count: incident.eventCount, duration: duration(incident.durationMs), when: when(incident.lastSeen) });
  const byResult = (key: "blocked" | "failed" | "passed") => overview.timeline.map((bucket) => bucket.byResult[key]);
  const reason = {
    missing: () => t("posture.missing"),
    critical: () => t("posture.critical", { count: overview.criticalIncidents }),
    open: () => t("posture.open", { count: overview.activeIncidents }),
    silent: () => t("posture.silent"),
    clear: () => t("posture.clear", { events: number(overview.eventsToday), blocked: number(overview.blockedToday) }),
  }[overview.postureReason]();

  const figures = (
    <Figures
      label={t("figure.label")}
      items={[
        {
          key: "open",
          number: <Link href={`${INCIDENTS}?status=live`}>{number(overview.activeIncidents)}</Link>,
          label: t("figure.open"),
          tone: overview.criticalIncidents > 0 ? "bad" : undefined,
          note: (
            <Link href={`${INCIDENTS}?status=live&severity=1`}>
              {overview.criticalIncidents > 0 ? t("figure.critical", { count: number(overview.criticalIncidents) }) : t("figure.noneCritical")}
            </Link>
          ),
        },
        {
          key: "events",
          number: <Link href={EVENTS}>{number(overview.eventsToday)}</Link>,
          label: t("figure.events", { hours: WINDOW_HOURS }),
          note: t("figure.refused", { count: number(overview.blockedToday) }),
        },
        {
          key: "risk",
          number: <Link href={EVENTS}>{number(overview.highRiskEventsToday)}</Link>,
          label: t("figure.risk"),
          note: t("figure.riskNote"),
        },
        {
          key: "alerts",
          number: number(deliveries.sent),
          label: t("figure.alerts"),
          tone: deliveries.failed > 0 ? "bad" : undefined,
          note: t("figure.alertsNote", { failed: number(deliveries.failed), skipped: number(deliveries.skipped) }),
        },
      ]}
    />
  );

  return (
    <SecurityFrame {...frame} tab="overview" open={overview.activeIncidents} figures={figures}>
      <Posture level={overview.posture} label={t("posture.label")} name={t(`posture.${overview.posture}`)} reason={reason}>
        {overview.openIncidents[0] && (
          <Link href={`${INCIDENTS}/${overview.openIncidents[0].reference}`} className="adm-btn adm-btn--main">
            {t("posture.go")}
          </Link>
        )}
      </Posture>

      <div className="ains-two">
        <TimelineChart
          title={t("hourly.title")}
          note={t("hourly.note")}
          summary={t("hourly.caption")}
          labels={overview.timeline.map((bucket) => hour.format(new Date(bucket.start)))}
          timeName={t("hourly.time")}
          empty={t("hourly.empty")}
          words={{ show: tChart("show"), hide: tChart("hide"), legend: tChart("legend"), keys: tChart("keys") }}
          series={[
            { key: "blocked", name: t("hourly.blocked"), stroke: "var(--ptec-series-views)", values: byResult("blocked") },
            { key: "failed", name: t("hourly.failed"), stroke: "var(--ptec-warning)", values: byResult("failed") },
            { key: "passed", name: t("hourly.passed"), stroke: "var(--ptec-series-visitors)", values: byResult("passed") },
          ]}
          marks={{
            key: "serious",
            name: t("hourly.serious"),
            stroke: "var(--ptec-danger)",
            values: overview.timeline.map((bucket) => bucket.bySeverity[1] + bucket.bySeverity[2]),
          }}
        />
        <div className="ains-side">
          <section aria-labelledby="sec-open">
            <SectionHead id="sec-open" title={t("openList.title")} note={t("openList.note")}>
              <Link href={INCIDENTS} className="adm-link">
                {t("openList.all")}
              </Link>
            </SectionHead>
            {overview.openIncidents.length === 0 ? (
              <p className="ains-none">{t("openList.none")}</p>
            ) : (
              <ul className="ains-list">
                {overview.openIncidents.map((incident) => (
                  <li key={incident.id}>
                    <div className="min-w-0">
                      <Link href={`${INCIDENTS}/${incident.reference}`} className="adm-title sec-name">
                        {incident.title}
                      </Link>
                      <p className="adm-meta">
                        <StatusWord status={incident.status} /> · {line(incident)}
                      </p>
                    </div>
                    <SeverityWord severity={incident.severity} />
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="sec-last">
            <SectionHead id="sec-last" title={t("openList.last")} note={t("openList.lastNote")} />
            {overview.lastIncident ? (
              <div className="sec-last">
                <Link href={`${INCIDENTS}/${overview.lastIncident.reference}`} className="adm-title sec-name">
                  {overview.lastIncident.title}
                </Link>
                <p className="adm-meta">
                  {overview.lastIncident.reference} · <SeverityWord severity={overview.lastIncident.severity} /> ·{" "}
                  <StatusWord status={overview.lastIncident.status} />
                </p>
                <p className="adm-meta">{line(overview.lastIncident)}</p>
              </div>
            ) : (
              <p className="adm-meta">{t("openList.never")}</p>
            )}
          </section>
        </div>
      </div>

      <div className="ains-half">
        <section aria-labelledby="sec-types">
          <SectionHead id="sec-types" title={t("byType.title")} note={t("byType.note", { hours: WINDOW_HOURS })} />
          {overview.threatBreakdown.length === 0 ? (
            <p className="ains-none">{t("byType.none")}</p>
          ) : (
            <BarList
              items={overview.threatBreakdown.map((row) => ({
                key: row.type,
                name: named("type", row.type),
                value: number(row.count),
                percent: (row.count / most) * 100,
                href: `${EVENTS}?type=${encodeURIComponent(row.type)}`,
              }))}
            />
          )}
        </section>
        <section aria-labelledby="sec-health">
          <SectionHead id="sec-health" title={t("health.title")} note={t("health.note")} />
          <ServiceList services={overview.monitoring.services} />
        </section>
      </div>

      <div className="ains-half">
        <section aria-labelledby="sec-area">
          <SectionHead id="sec-area" title={t("area.title")} />
          <ul className="ains-list">
            {(
              [
                ["auth", overview.authEventsToday],
                ["limits", overview.rateLimitEventsToday],
                ["uploads", overview.uploadEventsToday],
              ] as const
            ).map(([key, count]) => (
              <li key={key}>
                <div className="min-w-0">
                  <p className="adm-title">{t(`area.${key}`)}</p>
                  <p className="adm-meta">{t(`area.${key}Note`)}</p>
                </div>
                <b className="sec-count">{number(count)}</b>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="sec-blocks">
          <SectionHead id="sec-blocks" title={t("blocks.title")} note={t("blocks.note")} />
          {blocks === null ? (
            <p className="ains-note">{t("blocks.unread")}</p>
          ) : blocks.length === 0 ? (
            <p className="ains-none">{t("blocks.none")}</p>
          ) : (
            <ActiveBlocks
              blocks={blocks.map((block) => ({
                id: block.id,
                handle: block.handle,
                reason: block.reason,
                incidentReference: block.incidentReference,
                placed: tBlocks("placed", { when: when(block.createdAt), admin: block.createdBy.slice(0, 8) }),
                until: when(block.expiresAt),
              }))}
            />
          )}
        </section>
      </div>
    </SecurityFrame>
  );
}

/** The headline always carries its reason: "no events recorded" reads as good
 *  news when it far more often means collection has stopped. */
function Posture({
  level,
  label,
  name,
  reason,
  children,
}: {
  level: PostureLevel;
  label: string;
  name: string;
  reason: string;
  children: React.ReactNode;
}) {
  return (
    <section className="sec-posture" aria-label={label}>
      <div className="sec-posture-text" data-level={level}>
        <h2 className="ains-h">{name}</h2>
        <p>{reason}</p>
      </div>
      {children}
    </section>
  );
}
