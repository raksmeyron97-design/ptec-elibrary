import Link from "next/link";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { Nothing } from "@/components/admin/insights/parts";
import UrlFilters from "@/components/admin/insights/UrlFilters";
import { INPUT_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";
import Pagination from "@/components/ui/core/Pagination";
import { countLiveIncidents, listSecurityEvents, type EventFilters } from "@/lib/admin/security-console";
import type { SecurityEventType, Severity } from "@/lib/security/model";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { flatten, hrefWith, LinkLimits, one, ResultWord, Risk, SecurityFrame, securityWords, SeverityWord, type SearchParams } from "../_components/security-ui";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminSecurityConsole.meta");
  return { title: `${t("events")} - PTEC Library`, robots: { index: false, follow: false } };
}

const BASE_PATH = "/admin/security/events";
const PAGE_SIZE = 50;
const RESULTS = ["blocked", "failed", "success", "allowed"] as const;

/**
 * The raw event list, for investigation and not for browsing.
 *
 * The filter that matters most is `requestId`: the proxy mints one per request
 * (reusing Cloudflare's cf-ray when present) and sets it on the request and
 * the response, so pasting one here joins an event to the Cloudflare log line
 * and to the browser's own network entry. That is why it has its own field.
 *
 * No free-text search over `detail`: those strings are already scrubbed and
 * truncated, and a substring search over them invites the habit of putting
 * searchable content into a field that must not carry any.
 */
export default async function SecurityEventsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireRouteAccess("security.events");
  const [t, tFilters, locale, sp] = await Promise.all([
    getTranslations("adminSecurityConsole"),
    getTranslations("adminSecurity.filters"),
    getLocale(),
    searchParams,
  ]);

  const severityRaw = Number(one(sp, "severity"));
  const filters: EventFilters = {
    type: (one(sp, "type") as SecurityEventType) || "all",
    severity: severityRaw >= 1 && severityRaw <= 4 ? (severityRaw as Severity) : "all",
    service: one(sp, "service") ?? "all",
    result: one(sp, "result") ?? "all",
    requestId: (one(sp, "requestId") ?? "").slice(0, 100),
    incidentId: one(sp, "incidentId"),
    from: one(sp, "from") ?? null,
    to: one(sp, "to") ?? null,
    page: Math.max(0, Number.parseInt(one(sp, "page") ?? "1", 10) - 1 || 0),
    pageSize: PAGE_SIZE,
  };
  const [result, open] = await Promise.all([listSecurityEvents(filters), countLiveIncidents()]);
  const frame = { title: t("meta.events"), lead: t("events.lead"), tab: "events", open } as const;

  if (!result.available) {
    return (
      <SecurityFrame {...frame}>
        <Nothing title={t("events.missing")}>
          <p>{t("events.missingBody")}</p>
        </Nothing>
      </SecurityFrame>
    );
  }

  const { when, named } = securityWords(t, locale);
  const filtered = Object.keys(sp).some((key) => key !== "page" && one(sp, key));

  return (
    <SecurityFrame {...frame}>
      <form method="get" action={BASE_PATH} className="sec-trace">
        <label htmlFor="requestId" className={LABEL_CLASS}>
          {t("events.trace")}
        </label>
        <p id="requestId-note" className="adm-meta">
          {t.rich("events.traceNote", { c: (words) => <code className="sec-code">{words}</code> })}
        </p>
        <div className="sec-trace-row">
          <input
            id="requestId"
            name="requestId"
            defaultValue={filters.requestId}
            placeholder="8f2c1a9e-…"
            aria-describedby="requestId-note"
            className={INPUT_CLASS}
          />
          <button type="submit" className="adm-btn">
            {t("events.traceGo")}
          </button>
          {filters.requestId && (
            <Link href={hrefWith(BASE_PATH, sp, { requestId: undefined })} className="adm-link">
              {t("events.clear")}
            </Link>
          )}
        </div>
      </form>

      <UrlFilters
        pageParam="page"
        texts={{ find: tFilters("find"), none: tFilters("nothing") }}
        picks={[
          {
            param: "severity",
            label: t("col.level"),
            value: String(filters.severity),
            fallback: "all",
            options: [
              { value: "all", label: t("filter.allLevels") },
              ...([1, 2, 3, 4] as const).map((n) => ({ value: String(n), label: `${t(`severity.${n}`)} (${t("sev", { n })})` })),
            ],
          },
          {
            param: "result",
            label: t("col.result"),
            value: filters.result ?? "all",
            fallback: "all",
            options: [{ value: "all", label: t("filter.allResults") }, ...RESULTS.map((value) => ({ value, label: t(`result.${value}`) }))],
          },
          {
            param: "service",
            label: t("col.area"),
            value: filters.service ?? "all",
            fallback: "all",
            options: [
              { value: "all", label: t("filter.allAreas") },
              ...result.services.map((value) => ({ value, label: named("area_name", value) })),
            ],
          },
          {
            param: "type",
            label: t("col.type"),
            value: String(filters.type),
            fallback: "all",
            options: [{ value: "all", label: t("filter.allTypes") }, ...result.types.map((value) => ({ value, label: named("type", value) }))],
          },
        ]}
      />
      <p className="ains-status">
        <span role="status">{t("events.count", { count: result.total })}</span>
        {filtered && (
          <Link href={BASE_PATH} className="adm-link">
            {tFilters("clear")}
          </Link>
        )}
      </p>
      <LinkLimits base={BASE_PATH} params={sp} />

      {result.events.length === 0 ? (
        <Nothing title={t("events.none")} />
      ) : (
        <div className="ains-overflow">
          <table className="adm-table ains-table sec-table sec-events">
            <caption className="sr-only">{t("meta.events")}</caption>
            <thead>
              <tr>
                {(["when", "type", "level", "where", "actor", "result", "risk", "detail"] as const).map((key) => (
                  <th key={key} scope="col">
                    {t(`col.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.events.map((event) => (
                <tr key={event.id}>
                  <td data-label={t("col.when")}>{when(event.occurredAt)}</td>
                  <td>
                    <span className="adm-title">{named("type", event.type)}</span>
                    <code className="sec-code">{event.type}</code>
                  </td>
                  <td data-label={t("col.level")}>
                    <SeverityWord severity={event.severity} />
                  </td>
                  <td data-label={t("col.where")}>
                    <span className="sec-code">{event.where}</span>
                  </td>
                  <td data-label={t("col.actor")}>
                    {named("actor", event.actorType)}
                    {event.actorId && <code className="sec-code"> {event.actorId.slice(0, 8)}…</code>}
                  </td>
                  <td data-label={t("col.result")}>
                    <ResultWord result={event.result} />
                  </td>
                  <td data-label={t("col.risk")}>
                    <Risk score={event.riskScore} />
                  </td>
                  <td data-label={t("col.detail")}>
                    {event.detail ?? "—"}
                    {event.incidentId && (
                      <>
                        {" "}
                        <Link href={`${BASE_PATH}?incidentId=${event.incidentId}`} className="sec-ref">
                          {t("events.part")}
                        </Link>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="ains-pager">
        <Pagination
          currentPage={filters.page + 1}
          totalPages={result.totalPages}
          totalItems={result.total}
          pageSize={PAGE_SIZE}
          searchParams={flatten(sp)}
          basePath={BASE_PATH}
        />
      </div>
      <p className="adm-meta sec-foot">{t("events.privacy")}</p>
    </SecurityFrame>
  );
}
