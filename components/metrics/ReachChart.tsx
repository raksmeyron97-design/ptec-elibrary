"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { halfReach, reachPoints } from "@/lib/metrics/series";
import type { MetricReading } from "@/lib/metrics/types";
import MetricPlot from "./MetricPlot";

/** The points nearest these get a label below the graph. */
const MARKS = [0, 25, 50, 75, 100];

export default function ReachChart({ reading, locale }: { reading: MetricReading; locale: string }) {
  const t = useTranslations("contentMetrics.reach");
  const nf = numberFormat(locale);
  const [active, setActive] = useState<number | null>(null);

  const points = reachPoints(reading.reach);
  const pct = (value: number) => t("percent", { n: nf.format(Math.round(value)) });
  const half = halfReach(points);
  const summary = half >= 100 ? t("halfEnd") : half < 1 ? t("halfStart") : t("half", { percent: pct(half) });
  const ticks = MARKS.flatMap((mark) => {
    const index = points.findIndex((point) => point.percent === mark);
    return index < 0 ? [] : [{ index, label: pct(mark), extra: false }];
  });

  return (
    <div className="cmc cmc-reach">
      <p className="cmc-sum">{summary}</p>
      <MetricPlot
        small
        series={[{ id: "reach", color: "var(--cm-views)", values: points.map((point) => point.share), fill: true }]}
        positions={points.map((point) => point.percent / 100)}
        maximum={100}
        formatValue={pct}
        ticks={ticks}
        active={active}
        onActive={setActive}
        card={(index) => (
          <>
            <strong>{t("at", { percent: pct(points[index].percent) })}</strong>
            <span><span>{t("still")}</span><b>{pct(points[index].share)}</b></span>
          </>
        )}
        label={t("label", { summary })}
        hint={t("keys")}
        valueText={(index) => t("value", { percent: pct(points[index].percent), share: pct(points[index].share) })}
      />
      <table className="cmc-sr">
        <caption>{t("title")}</caption>
        <thead><tr><th scope="col">{t("place")}</th><th scope="col">{t("still")}</th></tr></thead>
        <tbody>
          {points.map((point) => <tr key={point.percent}><th scope="row">{pct(point.percent)}</th><td>{pct(point.share)}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}
