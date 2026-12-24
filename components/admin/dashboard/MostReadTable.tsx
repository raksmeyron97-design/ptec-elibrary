import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { TopContentRow } from "@/lib/admin/intelligence";
import DashPanel from "./DashPanel";
import DashCover from "./DashCover";
import { Meter } from "./Figure";
import { numberFormat } from "./formatters";

const ROWS = 6;

/**
 * "Most read": the period's most-viewed records, by measured detail views with
 * staff visits already left out. Posts are left out on purpose: this is the
 * collection being read, and a news post is not a holding.
 */
export default function MostReadTable({
  rows,
  periodTitle,
  reportHref,
  editable,
}: {
  rows: TopContentRow[];
  /** e.g. "Last 30 days", already in the reader's language. */
  periodTitle: string;
  reportHref: string;
  editable: Partial<Record<TopContentRow["type"], boolean>>;
}) {
  const t = useTranslations("adminDashboard.library.shelf");
  const tType = useTranslations("adminDashboard.content.types");
  const tCols = useTranslations("adminDashboard.content.cols");
  const nf = numberFormat(useLocale());
  const top = rows.filter((r) => r.type !== "post" && r.views > 0).slice(0, ROWS);

  return (
    <DashPanel
      id="most-read"
      title={t("title", { range: periodTitle })}
      action={
        <Link href={reportHref} className="dash-link">
          {t("report")}
        </Link>
      }
    >
      {top.length === 0 ? (
        <p className="dash-none">{t("empty")}</p>
      ) : (
        <table className="dash-table">
          <thead>
            <tr>
              <th scope="col">{tCols("title")}</th>
              <th scope="col" className="w-[30%]">{tCols("views")}</th>
              <th scope="col" className="dash-hide-phone w-[16%]">{tCols("downloads")}</th>
            </tr>
          </thead>
          <tbody>
            {top.map((r) => {
              const href = editable[r.type] ? r.editHref : r.publicHref;
              return (
                <tr key={`${r.type}:${r.id}`}>
                  <th scope="row">
                    <div className="dash-record">
                      <DashCover coverUrl={r.coverUrl} seed={r.id} category={r.department} />
                      <div>
                        {href ? (
                          <Link href={href} className="dash-item-title" dir="auto">
                            <span className="dash-clamp">{r.title}</span>
                          </Link>
                        ) : (
                          <span className="dash-item-title dash-clamp" dir="auto">{r.title}</span>
                        )}
                        <span className="dash-small" dir="auto">
                          {[tType(r.type), r.department].filter(Boolean).join(" · ")}
                        </span>
                      </div>
                    </div>
                  </th>
                  <td>
                    <span className="dash-bar">
                      <Meter pct={(r.views / top[0].views) * 100} />
                      <b>{nf.format(r.views)}</b>
                    </span>
                  </td>
                  <td className="dash-hide-phone">{nf.format(r.downloads)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </DashPanel>
  );
}
