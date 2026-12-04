import { getTranslations, getLocale } from "next-intl/server";
import { MousePointerClick, BookOpenCheck, Download, Search, Eye, Activity } from "lucide-react";
import type { DiscoveryRates, DiscoveryVolumes } from "@/lib/admin/dashboard-shared";
import InfoTip from "./InfoTip";
import { numberFormat } from "./formatters";
import { deriveRateComparison } from "./engagement-insights";
import { deltaClass } from "./trend-style";

export type ConversionSummary = {
  valuePct: number | null;
  prevPct: number | null;
  insufficient: boolean;
};

type RateKey = "searchCtr" | "readRate" | "downloadRate";
const ATTRIBUTION: Record<RateKey, "attributable" | "independent"> = {
  searchCtr: "attributable",
  readRate: "independent",
  downloadRate: "independent",
};

/**
 * Verified engagement insight cards. These remain two independent pathways,
 * never a sequential funnel: only search → result click is attributable.
 */
export default async function EngagementPathways({
  volumes,
  prevVolumes,
  rates,
  prevRates,
  compare,
  conversion,
}: {
  volumes: DiscoveryVolumes;
  prevVolumes: DiscoveryVolumes;
  rates: DiscoveryRates;
  prevRates: DiscoveryRates;
  compare: boolean;
  conversion?: ConversionSummary;
}) {
  const [t, locale] = await Promise.all([getTranslations("adminDashboard.discovery"), getLocale()]);
  const nf = numberFormat(locale);
  const prevDenominator: Record<RateKey, number> = {
    searchCtr: prevVolumes.searches,
    readRate: prevVolumes.detailViews,
    downloadRate: prevVolumes.detailViews,
  };
  const numerator: Record<RateKey, number | null> = {
    searchCtr: volumes.resultClicks,
    readRate: volumes.readerOpens,
    downloadRate: volumes.downloadsOrSaves,
  };
  const denominator: Record<RateKey, number> = {
    searchCtr: volumes.searches,
    readRate: volumes.detailViews,
    downloadRate: volumes.detailViews,
  };

  const rateRow = (
    key: RateKey,
    icon: React.ReactNode,
    tint: "views" | "reader" | "downloads",
    collecting: boolean,
  ) => {
    const rate = rates[key];
    const previous = prevRates[key];
    const comparison = deriveRateComparison({
      current: rate,
      previous,
      previousDenominator: prevDenominator[key],
      compare,
      collecting,
    });
    const count = numerator[key];
    return (
      <div key={key} className="flex min-w-0 items-center gap-2.5 py-1">
        <span className={`dash-ico dash-ico--${tint} dash-ico--sm`} aria-hidden="true">{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-xs font-semibold text-text-body">
            <span>{t(`rates.${key}`)}</span>
            <InfoTip label={t(`rates.${key}`)} text={t(`rates.${key}Def`)} />
          </div>
          <p className="text-xs tabular-nums text-text-muted">
            {collecting || count === null
              ? t("collecting")
              : t("ratio", { numerator: nf.format(count), denominator: nf.format(denominator[key]) })}
          </p>
          <p className="mt-0.5 text-[11px] font-medium text-text-muted">
            {t(`attribution.${ATTRIBUTION[key]}`)}
          </p>
        </div>
        <div className="shrink-0 text-end">
          <p className="text-xl font-bold leading-tight tabular-nums text-text-heading">
            {collecting
              ? <span className="text-xs font-semibold text-info-text">{t("collecting")}</span>
              : rate.pct !== null && rate.comparable ? `${rate.pct}%` : "—"}
          </p>
          {comparison.showPrevious && previous.pct !== null && (
            <p className="text-xs tabular-nums text-text-muted">
              {t("prevPct", { pct: previous.pct })}
              {comparison.delta !== null && comparison.delta !== 0 && (
                <span className={`ms-1 font-semibold ${deltaClass(comparison.delta)}`}>
                  {comparison.delta > 0 ? "+" : ""}{comparison.delta}
                </span>
              )}
            </p>
          )}
          {!collecting && rate.pct !== null && !rate.comparable && (
            <p className="max-w-[128px] text-xs leading-3 text-text-muted">{t("notComparable")}</p>
          )}
        </div>
      </div>
    );
  };

  const readerCollecting = volumes.readerOpens === null;

  /* Column spans for the WIDE placement.

     Every `xl:` rule here used to force this panel back to a single column,
     because it lived in a 4-of-12 slot on the Overview. It now spans the row,
     so the three pathway cards sit side by side and the volume evidence runs
     underneath them at full measure. The two leading cards share the row with
     the conversion card when there is one, and split it between them when
     there is not — an empty third of a strip is the void this change exists to
     remove, so it must not be reintroduced by a fixed span. */
  const leadSpan = conversion ? "xl:col-span-2" : "xl:col-span-3";

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
      <article className={`${leadSpan} dash-pathway p-4`}>
        <h3 className="dash-pathway-title">
          <Search className="size-3.5" aria-hidden="true" />
          {t("pathway.search")}
        </h3>
        <div className="mt-2">
          {rateRow("searchCtr", <MousePointerClick className="h-[15px] w-[15px]" />, "views", false)}
        </div>
        <p className="mt-2 text-xs leading-4 text-text-muted">{t("pathway.searchNote")}</p>
      </article>

      <article className={`${leadSpan} dash-pathway p-4`}>
        <h3 className="dash-pathway-title">
          <Eye className="size-3.5" aria-hidden="true" />
          {t("pathway.content")}
        </h3>
        <div className="mt-2 divide-y divide-[var(--dash-line-subtle)]">
          {rateRow("readRate", <BookOpenCheck className="h-[15px] w-[15px]" />, "reader", readerCollecting)}
          {rateRow("downloadRate", <Download className="h-[15px] w-[15px]" />, "downloads", false)}
        </div>
      </article>

      {conversion && (
        <article className="dash-pathway p-4 md:col-span-2 xl:col-span-2">
          <h3 className="dash-pathway-title">
            <Activity className="size-3.5" aria-hidden="true" />
            {t("conversion")}
          </h3>
          <div className="mt-2 flex items-center gap-3 py-1">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 text-xs font-semibold text-text-body">
                {t("conversionShortDef")}
                <InfoTip label={t("conversion")} text={t("conversionDef")} />
              </div>
            </div>
            <div className="shrink-0 text-end">
              <p className="text-xl font-bold leading-none tabular-nums text-text-heading">
                {conversion.insufficient || conversion.valuePct === null
                  ? <span className="text-xs font-semibold text-text-muted">{t("conversionInsufficient")}</span>
                  : `${conversion.valuePct}%`}
              </p>
              {compare && !conversion.insufficient && conversion.prevPct !== null && (
                <p className="mt-1 text-xs tabular-nums text-text-muted">{t("prevPct", { pct: conversion.prevPct })}</p>
              )}
            </div>
          </div>
        </article>
      )}

      <article className="dash-pathway p-4 md:col-span-2 xl:col-span-6">
        <h3 className="dash-pathway-title">{t("volumeEvidence")}</h3>
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-5">
          {(
            [
              ["searches", volumes.searches, prevVolumes.searches],
              ["resultClicks", volumes.resultClicks, prevVolumes.resultClicks],
              ["detailViews", volumes.detailViews, prevVolumes.detailViews],
              ["readerOpens", volumes.readerOpens, prevVolumes.readerOpens],
              ["downloadsOrSaves", volumes.downloadsOrSaves, prevVolumes.downloadsOrSaves],
            ] as const
          ).map(([key, value, previous]) => (
            <div key={key} className="min-w-0">
              <dt className="dash-truncate text-xs font-medium text-text-muted">{t(`volumes.${key}`)}</dt>
              <dd className="mt-0.5 text-base font-bold tabular-nums text-text-heading">
                {value === null ? t("collectingShort") : nf.format(value)}
                {compare && previous !== null && previous > 0 && value !== null && (
                  <span className="ms-1 text-xs font-normal text-text-muted">{t("prev", { value: nf.format(previous) })}</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </article>

      <p className="text-xs leading-4 text-text-muted md:col-span-2 xl:col-span-6">{t("definition")}</p>
    </div>
  );
}
