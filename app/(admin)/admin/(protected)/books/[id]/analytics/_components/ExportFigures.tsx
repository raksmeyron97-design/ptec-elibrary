"use client";

import { useTranslations } from "next-intl";
import { Download } from "lucide-react";
import { toCsv } from "@/lib/admin/csv";
import type { MetricDay } from "@/lib/metrics/types";

/** Downloads the daily rows. They are on the page already, so no request. */
export default function ExportFigures({ days, name }: { days: MetricDay[]; name: string }) {
  const t = useTranslations("adminBookAnalytics.export");

  function save() {
    const csv = toCsv(days, [
      { key: "date", header: t("date"), value: (d) => d.date },
      { key: "views", header: t("views"), value: (d) => d.views },
      { key: "opens", header: t("opens"), value: (d) => d.opens },
      { key: "downloads", header: t("downloads"), value: (d) => d.downloads },
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name}.csv`;
    link.click();
    // Some browsers read the address after the click returns.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
    <button
      type="button"
      onClick={save}
      disabled={days.length === 0}
      title={days.length === 0 ? t("nothing") : undefined}
      className="adm-btn bg-brand cma-export"
    >
      <Download aria-hidden="true" /> {t("button")}
    </button>
  );
}
