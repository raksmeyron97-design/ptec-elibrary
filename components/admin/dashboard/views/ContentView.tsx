import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { ExternalLink, Pencil, Search } from "lucide-react";
import {
  getContentIntelligence,
  CONTENT_PRESETS,
  PRIMARY_CONTENT_PRESETS,
  type ContentPreset,
} from "@/lib/admin/intelligence";
import { serializeDashboardFilters, type DashboardFilters } from "@/lib/admin/dashboard-shared";
import CollectionHealthCards from "../CollectionHealthCards";
import ContentPresetMenu from "../ContentPresetMenu";
import DashCover from "../DashCover";
import DashPanel from "../DashPanel";
import DataFreshnessBar from "../DataFreshnessBar";
import Figure, { Meter } from "../Figure";
import InfoTip from "../InfoTip";
import { numberFormat } from "../formatters";

function parsePreset(raw: string | undefined): ContentPreset {
  return (CONTENT_PRESETS as readonly string[]).includes(raw ?? "") ? (raw as ContentPreset) : "top";
}

function parsePage(raw: string | undefined): number {
  const n = parseInt(raw ?? "1", 10);
  return Number.isFinite(n) && n >= 1 && n <= 1000 ? n : 1;
}

export default async function ContentView({
  filters,
  presetParam,
  pageParam,
  qParam,
}: {
  filters: DashboardFilters;
  presetParam?: string;
  pageParam?: string;
  qParam?: string;
}) {
  const t = await getTranslations("adminDashboard.content");
  const tRange = await getTranslations("adminDashboard.rangeLabel");
  const locale = await getLocale();
  const tKpi = await getTranslations("adminDashboard.kpi");
  const nf = numberFormat(locale);

  const preset = parsePreset(presetParam);
  const q = (qParam ?? "").trim().slice(0, 80);
  const data = await getContentIntelligence(filters, { page: parsePage(pageParam), preset, q });
  const rangeLabel = filters.range === "custom" ? data.rangeLabel : tRange(filters.range);

  const baseQs = serializeDashboardFilters(filters);
  // Language-chip link: same view, language filter applied (or cleared when
  // the chip's language is already the active filter).
  const langHref = (lang: "en" | "km") => {
    const sp = new URLSearchParams(
      serializeDashboardFilters({ ...filters, contentLanguage: filters.contentLanguage === lang ? "all" : lang }),
    );
    if (preset !== "top") sp.set("preset", preset);
    if (q) sp.set("q", q);
    const s = sp.toString();
    return s ? `/admin?${s}` : "/admin";
  };
  const hrefFor = (p: ContentPreset, page = 1, keepQ = true) => {
    const sp = new URLSearchParams(baseQs);
    if (p !== "top") sp.set("preset", p);
    if (page > 1) sp.set("page", String(page));
    if (keepQ && q) sp.set("q", q);
    const s = sp.toString();
    return s ? `/admin?${s}` : "/admin";
  };

  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));
  // A per-row "+N" trend is redundant noise until the previous period holds
  // real data (same base-20 floor as the KPI percentage rule) — hide the
  // whole column until two comparable periods exist.
  const showTrend = filters.compare && data.prevPeriodViews >= 20;
  const overflowPresets = CONTENT_PRESETS.filter((p) => !PRIMARY_CONTENT_PRESETS.includes(p));
  const maxViewsPer = Math.max(1, ...data.departments.map((x) => x.viewsPerResource ?? 0));

  const maxViews = Math.max(1, ...data.rows.map((row) => row.views));

  const missingLabel = (missing: string[]) =>
    missing.length === 0
      ? t("metaComplete")
      : t("metaMissing", { fields: missing.map((m) => t(`missingFields.${m}`)).join(", ") });
  const metaColor = (pct: number) =>
    pct >= 80 ? "var(--ptec-series-visitors)" : pct >= 50 ? "var(--ptec-series-downloads)" : "var(--ptec-danger)";

  const { activity, health } = data;

  return (
    <div className="dash-view">
      <div className="dash-row">
        <div className="dash-figures">
          <Figure
            name={tKpi("viewsTitle")}
            definition={tKpi("viewsDef")}
            value={nf.format(activity.views.value)}
            trend={activity.views.trend}
            spark={activity.views.spark}
            accent="views"
          />
          <Figure
            name={tKpi("readerOpensTitle")}
            definition={tKpi("readerOpensDef")}
            value={nf.format(activity.readerOpens.value)}
            trend={activity.readerOpens.trend}
            spark={activity.readerOpens.spark}
            accent="reader"
          />
          <Figure
            name={tKpi("downloadsTitle")}
            definition={tKpi("downloadsDef")}
            value={nf.format(activity.downloads.value)}
            trend={activity.downloads.trend}
            spark={activity.downloads.spark}
            accent="downloads"
          />
          <Figure
            name={t("completeMetadata")}
            definition={t("metaFormula")}
            value={health.avgCompleteness === null ? "–" : `${health.avgCompleteness}%`}
            meter={
              health.avgCompleteness === null
                ? null
                : { pct: health.avgCompleteness, color: metaColor(health.avgCompleteness) }
            }
            note={t("averageOfAll")}
          />
        </div>
      </div>

      <div className="dash-row">
        <DashPanel
          id="content-table"
          title={t("tableTitle")}
          note={
            q
              ? t("tableCountFiltered", { count: nf.format(data.total), q })
              : t("tableCount", { count: nf.format(data.total), range: rangeLabel })
          }
        >
          <div className="dash-table-tools">
            <nav aria-label={t("presetsLabel")} className="dash-choices">
              {PRIMARY_CONTENT_PRESETS.map((p) => (
                <Link key={p} href={hrefFor(p)} aria-current={p === preset ? "page" : undefined} className="dash-choice">
                  {t(`presets.${p}`)}
                </Link>
              ))}
            </nav>
            <ContentPresetMenu
              current={preset}
              options={overflowPresets.map((p) => ({ value: p, label: t(`presets.${p}`), href: hrefFor(p) }))}
              label={t("moreViews")}
            />
            <form action="/admin" method="get" className="dash-find" role="search">
              {[...new URLSearchParams(baseQs).entries()].map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
              {preset !== "top" && <input type="hidden" name="preset" value={preset} />}
              <Search aria-hidden="true" />
              <input
                type="search"
                name="q"
                defaultValue={q}
                maxLength={80}
                placeholder={t("searchPlaceholder")}
                aria-label={t("searchPlaceholder")}
              />
            </form>
          </div>

          {data.rows.length === 0 ? (
            <p className="dash-none">{t("emptyPreset")}</p>
          ) : (
            <section className="dash-scroll" tabIndex={0} aria-labelledby="content-table-heading">
              <table className="dash-table min-w-[640px] sm:min-w-[860px]">
                <thead>
                  <tr>
                    <th scope="col" className="w-[36%]">{t("cols.title")}</th>
                    <th scope="col" data-start="" className="dash-hide-phone">{t("cols.language")}</th>
                    <th scope="col">{t("cols.engagement")}</th>
                    <th scope="col">{t("cols.downloads")}</th>
                    <th scope="col">
                      {t("cols.conversion")}
                      <InfoTip label={t("cols.conversion")} text={t("conversionFormula")} />
                    </th>
                    {showTrend && <th scope="col">{t("cols.trend")}</th>}
                    <th scope="col">
                      {t("cols.metadata")}
                      <InfoTip label={t("cols.metadata")} text={t("metaFormula")} />
                    </th>
                    <th scope="col">
                      <span className="sr-only">{t("cols.actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={`${row.type}-${row.id}`}>
                      <th scope="row">
                        <div className="dash-record">
                          <DashCover
                            coverUrl={row.coverUrl}
                            seed={row.id}
                            category={row.department}
                          />
                          <div>
                            <span className="dash-item-title dash-clamp" dir="auto">
                              {row.title}
                            </span>
                            <span className="dash-small" dir="auto">
                              {[t(`types.${row.type}`), row.department, row.published ? null : t("draft")]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </div>
                        </div>
                      </th>
                      <td data-start="" className="dash-hide-phone">
                        {row.language ? (
                          <Link
                            href={langHref(row.language)}
                            aria-label={t("filterByLang", { lang: t(`langShort.${row.language}`) })}
                            aria-current={filters.contentLanguage === row.language ? "true" : undefined}
                            className="dash-link"
                          >
                            {t(`langShort.${row.language}`)}
                          </Link>
                        ) : (
                          "–"
                        )}
                      </td>
                      <td>
                        <span className="dash-bar">
                          <Meter pct={(row.views / maxViews) * 100} />
                          <b>{nf.format(row.views)}</b>
                        </span>
                        <span className="dash-small dash-hide-phone whitespace-nowrap">
                          {t("engagementSub", {
                            viewers: nf.format(row.uniqueViewers),
                            opens: nf.format(row.readerOpens),
                          })}
                        </span>
                      </td>
                      <td>{nf.format(row.downloads)}</td>
                      <td>{row.conversionPct === null ? "–" : `${row.conversionPct}%`}</td>
                      {showTrend && (
                        <td>
                          {row.delta === 0 ? (
                            <span className="dash-small">
                              0<span className="sr-only">, {t("noChange")}</span>
                            </span>
                          ) : (
                            <span className={row.delta > 0 ? "dash-up" : "dash-down"}>
                              {row.delta > 0 ? "+" : "−"}
                              {nf.format(Math.abs(row.delta))}
                            </span>
                          )}
                        </td>
                      )}
                      <td title={missingLabel(row.missing)}>
                        {row.completeness}%
                        <span className="sr-only">, {missingLabel(row.missing)}</span>
                        <Meter pct={row.completeness} color={metaColor(row.completeness)} />
                      </td>
                      <td>
                        <span className="dash-acts">
                          <Link href={row.editHref} aria-label={t("edit", { title: row.title })}>
                            <Pencil aria-hidden="true" />
                          </Link>
                          {row.publicHref && (
                            <a
                              href={row.publicHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={t("viewPublic", { title: row.title })}
                            >
                              <ExternalLink aria-hidden="true" />
                            </a>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {totalPages > 1 && (
            <nav aria-label={t("paginationLabel")} className="dash-plot-foot">
              <span className="dash-note">{t("pageOf", { page: data.page, total: totalPages })}</span>
              <span className="flex gap-6">
                {data.page > 1 && (
                  <Link href={hrefFor(preset, data.page - 1)} className="dash-link">
                    {t("prevPage")}
                  </Link>
                )}
                {data.page < totalPages && (
                  <Link href={hrefFor(preset, data.page + 1)} className="dash-link">
                    {t("nextPage")}
                  </Link>
                )}
              </span>
            </nav>
          )}
        </DashPanel>
      </div>

      <div className="dash-row">
        <DashPanel id="dept" title={t("deptTitle")}>
          {data.departments.length === 0 ? (
            <p className="dash-none">{t("deptEmpty")}</p>
          ) : (
            <section className="dash-scroll" tabIndex={0} aria-labelledby="dept-heading">
              <table className="dash-table min-w-[760px]">
                <thead>
                  <tr>
                    <th scope="col">{t("deptCols.name")}</th>
                    <th scope="col">{t("deptCols.resources")}</th>
                    <th scope="col">{t("deptCols.views")}</th>
                    <th scope="col">{t("deptCols.viewsPer")}</th>
                    <th scope="col">{t("deptCols.downloadsPer")}</th>
                    <th scope="col">{t("deptCols.conversion")}</th>
                    <th scope="col">{t("deptCols.neverViewed")}</th>
                    <th scope="col">{t("deptCols.completeMeta")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.departments.map((d) => (
                    <tr key={d.name}>
                      <th scope="row" dir="auto">{d.name}</th>
                      <td>{nf.format(d.resources)}</td>
                      <td>{nf.format(d.views)}</td>
                      <td>
                        <span className="dash-bar">
                          <Meter pct={((d.viewsPerResource ?? 0) / maxViewsPer) * 100} />
                          <b>{d.viewsPerResource ?? "–"}</b>
                        </span>
                      </td>
                      <td>{d.downloadsPerResource ?? "–"}</td>
                      <td>{d.conversionPct === null ? "–" : `${d.conversionPct}%`}</td>
                      <td>{d.neverViewedPct === null ? "–" : `${d.neverViewedPct}%`}</td>
                      <td>{d.completeMetaPct === null ? "–" : `${d.completeMetaPct}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <p className="dash-small mt-2">{t("deptFormula")}</p>
        </DashPanel>
      </div>

      <div className="dash-row">
        <CollectionHealthCards health={health} />
      </div>

      <DataFreshnessBar generatedAt={data.generatedAt} />
    </div>
  );
}
