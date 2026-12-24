import { getTranslations, getLocale } from "next-intl/server";
import type { DiscoveryRates, DiscoveryVolumes } from "@/lib/admin/dashboard-shared";
import DashPanel from "./DashPanel";
import { Meter } from "./Figure";
import InfoTip from "./InfoTip";
import { numberFormat } from "./formatters";
import { deriveRateComparison } from "./engagement-insights";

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

/** Each rate in the colour of the event it counts. */
const COLOR: Record<RateKey, string> = {
  searchCtr: "var(--ptec-series-views)",
  readRate: "var(--ptec-series-reader)",
  downloadRate: "var(--ptec-series-downloads)",
};

/**
 * How often one event is followed by another. These stay separate rates and
 * are never drawn as a funnel: only search to result click is attributable,
 * and each rate says which kind it is.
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

  const rateRow = (key: RateKey, collecting: boolean) => {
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
    const pct = !collecting && rate.comparable ? rate.pct : null;
    return (
      <div key={key} className="dash-rate">
        <div className="dash-figure-name">
          <span>{t(`rates.${key}`)}</span>
          <InfoTip label={t(`rates.${key}`)} text={t(`rates.${key}Def`)} />
        </div>
        <p className="dash-figure-num">
          {pct === null ? "–" : `${pct}%`}
          {comparison.showPrevious && previous.pct !== null && (
            <span className="dash-small font-normal">{t("prevPct", { pct: previous.pct })}</span>
          )}
        </p>
        <Meter pct={pct ?? 0} color={COLOR[key]} />
        <p className="dash-small">
          {collecting || count === null
            ? t("collecting")
            : t("ratio", { numerator: nf.format(count), denominator: nf.format(denominator[key]) })}
          {" · "}
          {t(`attribution.${ATTRIBUTION[key]}`)}
        </p>
        {!collecting && rate.pct !== null && !rate.comparable && <p className="dash-small">{t("notComparable")}</p>}
      </div>
    );
  };

  const engaged = conversion && !conversion.insufficient ? conversion.valuePct : null;

  return (
    <DashPanel id="pathways" title={t("title")}>
      <div className="dash-rates">
        {rateRow("searchCtr", false)}
        {rateRow("readRate", volumes.readerOpens === null)}
        {rateRow("downloadRate", false)}
        {conversion && (
          <div className="dash-rate">
            <div className="dash-figure-name">
              <span>{t("conversion")}</span>
              <InfoTip label={t("conversion")} text={t("conversionDef")} />
            </div>
            <p className="dash-figure-num">
              {engaged === null ? "–" : `${engaged}%`}
              {compare && engaged !== null && conversion.prevPct !== null && (
                <span className="dash-small font-normal">{t("prevPct", { pct: conversion.prevPct })}</span>
              )}
            </p>
            <Meter pct={engaged ?? 0} color="var(--ptec-series-visitors)" />
            <p className="dash-small">{engaged === null ? t("conversionInsufficient") : t("conversionShortDef")}</p>
          </div>
        )}
      </div>
      <p className="dash-small mt-6">{t("definition")}</p>
    </DashPanel>
  );
}
