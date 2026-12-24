"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertOctagon, AlertTriangle, Clock, Info, X } from "lucide-react";
import type { TrendPoint } from "@/lib/admin/dashboard";
import type { DashboardMetric } from "@/lib/admin/dashboard-shared";
import { useMetricSelection } from "./MetricSelection";
import { ANALYTICS_CHART_TOKENS, METRIC_CHART_STYLE } from "./analytics/chart-tokens";
import { TREND_STYLE } from "./trend-style";

export type DrawerTopRow = {
  key: string;
  title: string;
  href: string;
  /** Primary figure for this metric, already formatted + localised. */
  value: string;
  /** Supporting context ("312 views · Books"). */
  secondary: string;
};

export type MetricDetailPayload = {
  title: string;
  definition: string;
  value: string;
  previous: string | null;
  change: string | null;
  changeDirection: "up" | "down" | "neutral" | null;
  series: TrendPoint[];
  prevSeries: TrendPoint[] | null;
  top: DrawerTopRow[];
  /** Alerts whose module relates to this metric. */
  alerts: { key: string; label: string; href: string; severity: string; severityLabel: string }[];
  reportHref: string;
  reportLabel: string;
  /** Attribution / measurement caveat, when one applies. */
  limitation: string | null;
};

export type HealthDetailPayload = {
  title: string;
  level: string;
  checks: { key: string; label: string; levelLabel: string; level: string; detail: string; href: string }[];
  reportHref: string;
  reportLabel: string;
};

/** Severity keeps a distinct shape as well as a colour. */
const ALERT_ICON: Record<string, typeof Info> = {
  critical: AlertOctagon,
  warning: AlertTriangle,
  pending: Clock,
};

const ALERT_STATUS: Record<string, string> = {
  critical: "dash-status--crit",
  warning: "dash-status--warn",
};

/** The shared status vocabulary, set on the row so its word takes the colour. */
const LEVEL_STATUS: Record<string, string> = {
  ok: "dash-status--ok",
  warn: "dash-status--warn",
  critical: "dash-status--crit",
  unknown: "dash-status--neutral",
};

/** This period in the measure's own colour, the previous one in grey, on zero:
 *  the same two lines as the main graph. */
function DrawerTrend({
  metric,
  series,
  prevSeries,
}: {
  metric: DashboardMetric;
  series: TrendPoint[];
  prevSeries: TrendPoint[] | null;
}) {
  const stroke = METRIC_CHART_STYLE[metric].stroke;
  const w = 320;
  const h = 84;
  const values = [...series.map((p) => p.value), ...(prevSeries ?? []).map((p) => p.value)];
  const max = Math.max(1, ...values);
  const path = (points: TrendPoint[]) =>
    points
      .map((p, i) => {
        const x = points.length > 1 ? (i / (points.length - 1)) * w : w / 2;
        const y = h - 2 - (p.value / max) * (h - 6);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width="100%"
      height={h}
      preserveAspectRatio="none"
      aria-hidden="true"
      className="mt-1"
    >
      <line x1="0" y1={h - 2} x2={w} y2={h - 2} stroke="currentColor" strokeOpacity=".12" strokeWidth="1" />
      {prevSeries && prevSeries.length > 1 && (
        <path
          d={path(prevSeries)}
          fill="none"
          stroke={ANALYTICS_CHART_TOKENS.previous}
          strokeWidth={ANALYTICS_CHART_TOKENS.comparisonLineWidth}
        />
      )}
      {series.length > 1 && (
        <path
          d={path(series)}
          fill="none"
          stroke={stroke}
          strokeWidth={ANALYTICS_CHART_TOKENS.lineWidth}
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}

/**
 * Side drawer with the full story behind one KPI: definition, current vs
 * previous, trend, the content driving it, related alerts and a route to the
 * full report. Rendered only while open (nothing is fetched or mounted for a
 * drawer nobody asked for), with a focus trap, Escape to close and focus
 * restored to the trigger.
 *
 * ── Why this portals to <body> ───────────────────────────────────────────
 * This component is mounted deep inside the Overview tree
 * (OverviewView → ExecutivePulse), and `position: fixed` only escapes to the
 * viewport while NO ancestor establishes a stacking context. Any ancestor that
 * does confines the whole subtree — the drawer's z-index then competes only
 * with its siblings inside that context, so the sticky tabs above it
 * painted straight over a z-index 51 drawer.
 *
 * Portalling makes the drawer a child of <body>, so it can never again be
 * captured by whatever the Overview tree grows above it. That is the durable
 * fix; raising z-index alone is not, because a trapped subtree loses regardless
 * of how large its numbers are.
 *
 * Safe for theming: `.theme-light` on the admin shell is an inert marker with
 * no CSS rule — every token resolves from `:root` on <html> (AdminThemeEnforcer),
 * which <body> is inside.
 */
export default function MetricDetailsDrawer({
  metrics,
  health,
}: {
  metrics: Record<DashboardMetric, MetricDetailPayload>;
  health: HealthDetailPayload;
}) {
  const t = useTranslations("adminDashboard.kpi");
  const { details, closeDetails } = useMetricSelection();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  // `document` only exists on the client, and createPortal needs a real node.
  // `details` always starts null, so the server renders nothing here either
  // way; this keeps the component correct if a drawer ever becomes openable
  // from initial state (e.g. deep-linked), where portalling on the very first
  // client render would not match the server's empty output.
  //
  // This trips `react-hooks/set-state-in-effect` (a warning, not an error — the
  // same one AdminSidebar carries). That is inherent to the SSR portal idiom:
  // replacing it with a bare `typeof document !== "undefined"` check silences
  // the rule by reintroducing the hydration mismatch it exists to prevent.
  const [mounted, setMounted] = useState(false);

  const open = details !== null;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeDetails();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      restoreRef.current?.focus?.();
    };
  }, [open, closeDetails]);

  if (!open || !mounted) return null;

  const isHealth = details === "health";
  const payload = isHealth ? null : metrics[details as DashboardMetric];
  const title = isHealth ? health.title : (payload?.title ?? "");

  return createPortal(
    <div className="dash-drawer-root" role="presentation">
      {/* Scrim: click to dismiss. Keyboard users have Escape and the close button. */}
      <div className="dash-drawer-scrim" onClick={closeDetails} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="dash-drawer dash-side"
      >
        <div className="dash-side-head">
          <div className="min-w-0">
            <p className="dash-small">{t("detailsEyebrow")}</p>
            <h2 className="dash-h">{title}</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={closeDetails}
            aria-label={t("closeDetails")}
            className="dash-side-x"
          >
            <X aria-hidden="true" />
          </button>
        </div>

        <div className="dash-side-body">
          {isHealth ? (
            <>
              <p>{health.level}</p>
              <ul className="dash-list">
                {health.checks.map((c) => (
                  <li key={c.key} className={`py-3 ${LEVEL_STATUS[c.level] ?? "dash-status--neutral"}`}>
                    <p className="flex justify-between gap-4">
                      <b>{c.label}</b>
                      <span className="dash-state">{c.levelLabel}</span>
                    </p>
                    <p className="dash-small">{c.detail}</p>
                    <Link href={c.href} className="dash-link">
                      {t("inspect")}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href={health.reportHref} className="dash-link">
                {health.reportLabel}
              </Link>
            </>
          ) : payload ? (
            <>
              <p className="dash-note">{payload.definition}</p>

              <dl className="dash-side-figures">
                <div>
                  <dt>{t("current")}</dt>
                  <dd>{payload.value}</dd>
                </div>
                <div>
                  <dt>{t("previousPeriod")}</dt>
                  <dd>{payload.previous ?? "–"}</dd>
                </div>
                <div>
                  <dt>{t("change")}</dt>
                  <dd className={payload.changeDirection ? TREND_STYLE[payload.changeDirection].className : undefined}>
                    {payload.change ?? "–"}
                  </dd>
                </div>
              </dl>

              <section>
                <h3 className="dash-side-h">{t("trendHeading")}</h3>
                <DrawerTrend metric={details as DashboardMetric} series={payload.series} prevSeries={payload.prevSeries} />
                <p className="dash-small mt-1">{t("trendLegend")}</p>
              </section>

              <section>
                <h3 className="dash-side-h">{t("topContentHeading")}</h3>
                {payload.top.length === 0 ? (
                  <p className="dash-note py-3">{t("noContentData")}</p>
                ) : (
                  <ol className="dash-list">
                    {payload.top.map((row) => (
                      <li key={row.key} className="dash-item">
                        <div className="dash-item-main">
                          <Link href={row.href} className="dash-item-title" dir="auto">
                            {row.title}
                          </Link>
                          <p className="dash-small">{row.secondary}</p>
                        </div>
                        <b>{row.value}</b>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              {payload.alerts.length > 0 && (
                <section>
                  <h3 className="dash-side-h">{t("relatedAlerts")}</h3>
                  <ul className="dash-list">
                    {payload.alerts.map((a) => {
                      // Severity is a shape and a word as well as a colour.
                      const Glyph = ALERT_ICON[a.severity] ?? Info;
                      return (
                        <li key={a.key} className={ALERT_STATUS[a.severity] ?? "dash-status--info"}>
                          <Link href={a.href} className="dash-item">
                            <Glyph className="dash-mark h-4 w-4 shrink-0" aria-hidden="true" />
                            <span className="sr-only">{a.severityLabel}</span>
                            <span className="dash-item-title dash-item-main">{a.label}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {payload.limitation && <p className="dash-note">{payload.limitation}</p>}

              <Link href={payload.reportHref} className="dash-link">
                {payload.reportLabel}
              </Link>
            </>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
