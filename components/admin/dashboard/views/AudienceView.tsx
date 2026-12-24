import Link from "next/link";
import { getTranslations, getLocale } from "next-intl/server";
import { getAudienceData } from "@/lib/admin/intelligence";
import { compareTrend, type DashboardFilters } from "@/lib/admin/dashboard-shared";
import BarChart from "../BarChart";
import DashPanel from "../DashPanel";
import DataFreshnessBar from "../DataFreshnessBar";
import Figure from "../Figure";
import { numberFormat } from "../formatters";

type Part = { name: string; value: number; color: string };

/** Two groups that make up a whole: their shares, then one bar of both. */
function Split({ label, parts, nf }: { label: string; parts: [Part, Part]; nf: Intl.NumberFormat }) {
  const total = parts[0].value + parts[1].value;
  const first = Math.round((parts[0].value / total) * 100);
  const shares = [first, 100 - first];
  return (
    <>
      <dl className="dash-split">
        {parts.map((part, i) => (
          <div key={part.name}>
            <dt>{part.name}</dt>
            <dd>
              <b style={{ color: part.color }}>{shares[i]}%</b> {nf.format(part.value)}
            </dd>
          </div>
        ))}
      </dl>
      <div className="dash-split-bar" role="img" aria-label={`${label}: ${parts.map((p, i) => `${p.name} ${shares[i]}%`).join(", ")}`}>
        {parts.filter((part) => part.value > 0).map((part) => (
          <i key={part.name} style={{ flexGrow: part.value, background: part.color }} />
        ))}
      </div>
    </>
  );
}

export default async function AudienceView({ filters }: { filters: DashboardFilters }) {
  const [t, tRange, locale, data] = await Promise.all([
    getTranslations("adminDashboard.audience"),
    getTranslations("adminDashboard.rangeLabel"),
    getLocale(),
    getAudienceData(filters),
  ]);
  const nf = numberFormat(locale);
  const rangeLabel = filters.range === "custom" ? data.rangeLabel : tRange(filters.range);
  const { registrations, activeUsers, localeSplit, visitorCoverage } = data;
  const totalViews = data.signedInViews + data.anonymousViews;
  const previously = (value: number | undefined) =>
    value === undefined || !filters.compare ? undefined : t("previously", { value: nf.format(value) });

  return (
    <div className="dash-view">
      <div className="dash-row">
        <div className="dash-figures">
          <Figure
            name={t("newRegistrations")}
            definition={t("newRegistrationsDef")}
            value={nf.format(registrations.total)}
            trend={registrations.trend}
            spark={registrations.series}
            accent="views"
            note={previously(registrations.trend?.previous)}
          />
          <Figure
            name={t("activeUsers")}
            definition={t("activeUsersDef")}
            value={nf.format(activeUsers.current)}
            trend={filters.compare ? compareTrend(activeUsers.current, activeUsers.previous, data.vsLabel) : null}
            meter={
              data.totalUsers > 0
                ? { pct: (activeUsers.current / data.totalUsers) * 100, color: "var(--ptec-series-reader)" }
                : null
            }
            note={
              <>
                {filters.compare && `${previously(activeUsers.previous)} · `}
                {t("registeredTotal", { count: nf.format(data.totalUsers) })}
              </>
            }
          />
          <Figure
            name={t("returningUsers")}
            value={nf.format(data.returningUsers)}
            meter={
              activeUsers.current > 0
                ? { pct: (data.returningUsers / activeUsers.current) * 100, color: "var(--ptec-series-downloads)" }
                : null
            }
            note={t("returningUsersDef")}
          />
          <Figure
            name={t("identifiedVisitors")}
            definition={t("identifiedVisitorsDef")}
            value={nf.format(visitorCoverage.identified)}
            note={
              visitorCoverage.untracked > 0
                ? t("untrackedNote", { count: nf.format(visitorCoverage.untracked) })
                : t("periodNote", { range: rangeLabel })
            }
          />
        </div>
      </div>

      <div className="dash-row">
        <DashPanel
          id="registrations"
          title={t("newRegistrations")}
          note={t("newRegistrationsDef")}
          action={
            <Link href="/admin/users" className="dash-link">
              {t("manageUsers")}
            </Link>
          }
        >
          <BarChart
            points={registrations.series}
            granularity={filters.range === "today" ? "hour" : "day"}
            label={t("accounts")}
            empty={t("registrationsEmpty")}
          />
        </DashPanel>
      </div>

      <div className="dash-row dash-row--half dash-row--tint">
        <DashPanel id="signed-in" title={t("signedInVsAnon")}>
          {totalViews === 0 ? (
            <p className="dash-none">–</p>
          ) : (
            <Split
              label={t("signedInVsAnon")}
              nf={nf}
              parts={[
                { name: t("signedIn"), value: data.signedInViews, color: "var(--ptec-series-visitors-ink)" },
                { name: t("anonymous"), value: data.anonymousViews, color: "var(--dash-blue)" },
              ]}
            />
          )}
          {totalViews < 30 && (
            <p className="dash-small mt-3">{t("smallDataNote", { count: nf.format(totalViews) })}</p>
          )}
        </DashPanel>
        <DashPanel id="locale-split" title={t("localeSplit")}>
          {localeSplit.en + localeSplit.km === 0 ? (
            <p className="dash-none">{t("localeCollecting")}</p>
          ) : (
            <Split
              label={t("localeSplit")}
              nf={nf}
              parts={[
                { name: t("khmer"), value: localeSplit.km, color: "var(--ptec-series-reader-ink)" },
                { name: t("english"), value: localeSplit.en, color: "var(--dash-blue)" },
              ]}
            />
          )}
        </DashPanel>
      </div>

      <DataFreshnessBar generatedAt={data.generatedAt} notes={[t("internalExcluded"), t("privacyNote")]} />
    </div>
  );
}
