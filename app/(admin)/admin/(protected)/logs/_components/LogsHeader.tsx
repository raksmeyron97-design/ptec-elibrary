"use client";

// The band: which dates, refresh, export. "Updated 20:14" is the only claim
// this page can make about freshness: nothing here polls or subscribes, data
// arrives when a filter changes or Refresh is pressed.

import { useTranslations } from "next-intl";
import { Download, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/admin/kit";
import type { RangePreset } from "@/lib/admin/activity-log-shared";
import CustomRange from "./CustomRange";

export type ExportState = "idle" | "busy" | "done" | "empty" | "error";

const PRESETS: Exclude<RangePreset, "custom">[] = ["24h", "7d", "30d", "90d"];
export const RANGE_KEY: Record<RangePreset, string> = { "24h": "last24h", "7d": "last7d", "30d": "last30d", "90d": "last90d", custom: "custom" };

export default function LogsHeader({
  range, customStart, customEnd, rangeLabel, updatedAt, pending, exportState, onParams, onRefresh, onExport,
}: {
  range: RangePreset;
  customStart: string | null;
  customEnd: string | null;
  rangeLabel: string;
  updatedAt: string;
  pending: boolean;
  exportState: ExportState;
  onParams: (updates: Record<string, string | null>) => void;
  onRefresh: () => void;
  onExport: () => void;
}) {
  const t = useTranslations("adminLogs");
  const feedback = { idle: "", busy: "", done: t("exportDone"), empty: t("exportEmpty"), error: t("exportError") }[exportState];

  return (
    <PageHeader
      title={t("title")}
      description={
        <>
          <p>{t("subtitle")}</p>
          <div className="ains-range">
            <div className="ains-days" role="group" aria-label={t("range.label")}>
              {PRESETS.map((preset) => (
                <button key={preset} type="button" aria-pressed={range === preset} onClick={() => onParams({ range: preset, start: null, end: null })}>
                  {t(`range.${RANGE_KEY[preset]}`)}
                </button>
              ))}
              <CustomRange
                active={range === "custom"}
                start={customStart}
                end={customEnd}
                onApply={(start, end) => onParams({ range: "custom", start, end })}
              />
            </div>
            <span className="ains-age">{t("showingRange", { range: rangeLabel })}</span>
            <span className="ains-age" aria-live="polite">
              {pending ? t("state.updating") : updatedAt ? t("state.updated", { time: updatedAt }) : t("state.manual")}
            </span>
          </div>
        </>
      }
      actions={
        <>
          <button type="button" className="ains-refresh" onClick={onRefresh} disabled={pending}>
            <RefreshCw className={pending ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
            {pending ? t("refreshing") : t("refresh")}
          </button>
          <button type="button" className="adm-btn bg-brand" onClick={onExport} disabled={exportState === "busy"} aria-describedby="logs-export-scope">
            <Download aria-hidden="true" />
            {exportState === "busy" ? t("exporting") : t("exportCsv")}
          </button>
          <span id="logs-export-scope" className="sr-only">{t("exportScopeHint")}</span>
          {/* Announced as well as shown: an export result the reader misses
              looks like an export that never ran. */}
          <p role="status" className="slog-export">
            {feedback}
            {exportState === "error" && (
              <button type="button" onClick={onExport}>{t("exportRetry")}</button>
            )}
          </p>
        </>
      }
    />
  );
}
