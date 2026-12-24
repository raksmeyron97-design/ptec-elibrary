"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AlertTriangle, Loader2, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { numberFormat } from "../formatters";
import type { EngagementBreakdownLoadState } from "./useEngagementBreakdown";

type DetailsMode = "mobile" | "tablet" | "desktop";

function detailsMode(): DetailsMode {
  if (typeof window === "undefined") return "tablet";
  if (window.matchMedia("(min-width: 1024px)").matches) return "desktop";
  if (window.matchMedia("(max-width: 767px)").matches) return "mobile";
  return "tablet";
}

function useDetailsMode(): DetailsMode {
  const [mode, setMode] = useState<DetailsMode>(detailsMode);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const mobile = window.matchMedia("(max-width: 767px)");
    const update = () => setMode(desktop.matches ? "desktop" : mobile.matches ? "mobile" : "tablet");
    desktop.addEventListener("change", update);
    mobile.addEventListener("change", update);
    return () => {
      desktop.removeEventListener("change", update);
      mobile.removeEventListener("change", update);
    };
  }, []);
  return mode;
}

function trapDialog(event: KeyboardEvent<HTMLElement>, close: () => void) {
  if (event.key === "Escape") {
    event.preventDefault();
    close();
    return;
  }
  if (event.key !== "Tab") return;
  const controls = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  );
  if (controls.length === 0) return;
  const first = controls[0];
  const last = controls.at(-1)!;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function DetailBody({
  load,
  metricLabel,
}: {
  load: EngagementBreakdownLoadState & { retry: () => void };
  metricLabel: string;
}) {
  const t = useTranslations("adminDashboard.engagement");
  const locale = useLocale();
  if (load.status === "loading" || load.status === "idle") {
    return (
      <p role="status" className="dash-note flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        {t("detailsLoading")}
      </p>
    );
  }
  if (load.status === "error") {
    return (
      <div role="alert" className="dash-status--crit">
        <p className="dash-state whitespace-normal">
          {load.error === "timeout" ? t("detailsTimeout") : t("detailsError")}
        </p>
        <button type="button" onClick={load.retry} className="dash-link">
          {t("retry")}
        </button>
      </div>
    );
  }

  const data = load.data;
  const showMetricRanking = !data.partial && data.ranking.status === "metric";
  const showFallback = !data.partial && data.ranking.status === "fallback";
  const number = numberFormat(locale);
  return (
    <>
      <dl className="dash-side-figures">
        <div>
          <dt>{metricLabel}</dt>
          <dd>{number.format(data.total)}</dd>
        </div>
      </dl>
      {data.partial && (
        <p role="status" className="dash-status--warn flex gap-2">
          <AlertTriangle className="dash-mark mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="dash-note">{t("partialDetails")}</span>
        </p>
      )}
      {data.scope.aggregationScope === "peakDay" && data.scope.representativeDate && (
        <p className="dash-note">{t("peakDayWithin", { date: data.scope.representativeDate })}</p>
      )}

      <section aria-labelledby="engagement-ranking-heading">
        <h4 id="engagement-ranking-heading" className="dash-side-h">
          {showMetricRanking
            ? t("topResourcesForMetric", { metric: metricLabel })
            : showFallback
              ? t("fallbackResources")
              : t("rankingUnavailable")}
        </h4>
        {(showMetricRanking || showFallback) && data.ranking.items.length > 0 ? (
          <ol className="dash-list">
            {data.ranking.items.map((item) => (
              <li key={`${item.type}:${item.id}`} className="dash-item">
                <Link href={item.editHref} dir="auto" className="dash-item-title dash-item-main">
                  {item.title}
                </Link>
                <b>{number.format(item.count)}</b>
              </li>
            ))}
          </ol>
        ) : (
          <p className="dash-note py-2">
            {data.ranking.reason === "noData" ? t("noChartData") : t("rankingUnavailableHint")}
          </p>
        )}
      </section>
      {data.unattributed > 0 && <p className="dash-small">{t("unattributed", { count: data.unattributed })}</p>}
    </>
  );
}

export default function SelectedBucketDetails({
  bucketLabel,
  metricLabel,
  plottedValue,
  selected,
  expanded,
  onExpandedChange,
  onClear,
  load,
}: {
  bucketLabel: string;
  metricLabel: string;
  plottedValue: number;
  selected: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onClear: () => void;
  load: EngagementBreakdownLoadState & { retry: () => void };
}) {
  const t = useTranslations("adminDashboard.engagement");
  const mode = useDetailsMode();
  const openerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (expanded) closeRef.current?.focus();
  }, [expanded, mode]);

  const closeDetails = () => {
    onExpandedChange(false);
    window.setTimeout(() => openerRef.current?.focus(), 0);
  };

  let panel: ReactNode = null;
  if (expanded) {
    const content = (
      <>
        <div className="dash-side-head">
          <h3 id="selected-bucket-details-title" className="dash-h">
            {t("detailsTitle", { date: bucketLabel })}
          </h3>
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
          <DetailBody load={load} metricLabel={metricLabel} />
        </div>
      </>
    );

    panel =
      mode === "tablet" ? (
        <section
          aria-labelledby="selected-bucket-details-title"
          className="dash-side dash-side--inline"
          onKeyDown={(event) => event.key === "Escape" && closeDetails()}
        >
          {content}
        </section>
      ) : (
        // Portalled for the reason given in MetricDetailsDrawer: a fixed panel
        // inside the page can be trapped by any ancestor's stacking context.
        createPortal(
          <>
            <div className="dash-drawer-scrim" aria-hidden="true" onClick={closeDetails} />
            <aside
              role="dialog"
              aria-modal="true"
              aria-labelledby="selected-bucket-details-title"
              data-placement={mode === "mobile" ? "sheet" : "side"}
              onKeyDown={(event) => trapDialog(event, closeDetails)}
              className="dash-drawer dash-side"
            >
              {content}
            </aside>
          </>,
          document.body,
        )
      );
  }

  return (
    <div className="mt-2">
      {selected ? (
        <>
          <p className="dash-picked">
            <span>
              {bucketLabel} · <b>{t("selectedSummary", { metric: metricLabel, value: plottedValue })}</b>
            </span>
            <button ref={openerRef} type="button" onClick={() => onExpandedChange(true)} className="dash-link">
              {t("viewDetails")}
            </button>
            <button type="button" onClick={onClear} aria-label={t("clearSelection")} className="dash-picked-x">
              <X aria-hidden="true" />
            </button>
          </p>
          {panel}
        </>
      ) : (
        <p className="dash-small">{t("selectionHint")}</p>
      )}
    </div>
  );
}
