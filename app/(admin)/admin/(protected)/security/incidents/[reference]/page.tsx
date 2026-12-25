import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/admin/kit";
import { SectionHead } from "@/components/admin/insights/parts";
import { getBlockCandidates, getIncidentDetail } from "@/lib/admin/security-console";
import { clientBlockingEnabled } from "@/lib/security/config";
import { formatRate, formatShare, incidentCopy, readIncidentLinkAction, refusedByLimiter } from "@/lib/security/notify/format";
import type { AttackerProfile } from "@/lib/security/profile";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import RefreshButton from "../../_components/RefreshButton";
import { ResultWord, Risk, securityWords, SeverityWord, StatusWord, Word } from "../../_components/security-ui";
import IncidentActions from "./IncidentActions";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminSecurityConsole.meta");
  return { title: `${t("incident")} - PTEC Library`, robots: { index: false, follow: false } };
}

const INCIDENTS = "/admin/security/incidents";

/**
 * One incident, everything known about it.
 *
 * ── What is shown, and what is not ──────────────────────────────────────────
 * The evidence list shows internal identifiers: profile UUIDs, request ids,
 * route shapes, signature classes. It does NOT show email addresses, raw IP
 * addresses or matched attack payloads, because none of those are stored:
 * `ip_hash` is a daily-rotating keyed hash, and only a signature CLASS is ever
 * recorded. An admin who needs to know which account a UUID belongs to looks
 * it up in /admin/users, which is a deliberate, audited step.
 */
export default async function IncidentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<{ action?: string | string[] }>;
}) {
  await requireRouteAccess("security.incident");

  const { reference } = await params;
  const detail = await getIncidentDetail(decodeURIComponent(reference));
  if (!detail) notFound();

  const [t, locale] = await Promise.all([getTranslations("adminSecurityConsole"), getLocale()]);
  const { number, when, duration, named } = securityWords(t, locale);
  const { incident, events, deliveries, audit, children } = detail;
  // From an alert's button. Opens a dialog; never performs the action.
  const initialAction = readIncidentLinkAction((await searchParams).action);
  const blocking = {
    enabled: clientBlockingEnabled(),
    candidates: clientBlockingEnabled() ? await getBlockCandidates(incident.id) : [],
  };

  const facts: [string, React.ReactNode][] = [
    [t("col.risk"), <Risk key="risk" score={incident.riskScore} />],
    [t("col.events"), number(incident.eventCount)],
    [
      t("col.duration"),
      incident.recoveredAt ? duration(incident.durationMs) : t("duration.ongoing", { duration: duration(incident.durationMs) }),
    ],
    [t("col.area"), named("area_name", incident.service)],
    [t("col.category"), named("category", incident.category)],
    [t("incident.firstSeen"), when(incident.firstSeen)],
    [t("incident.lastSeen"), when(incident.lastSeen)],
    [t("incident.alerts"), number(incident.alertCount)],
  ];

  return (
    <div className="adm-page ains sec">
      <PageHeader
        breadcrumb={
          <Link href={INCIDENTS} className="sec-back">
            ← {t("incident.back")}
          </Link>
        }
        title={<span dir="auto">{incident.title}</span>}
        description={
          <span className="sec-head-facts">
            <span>{incident.reference}</span>
            <SeverityWord severity={incident.severity} />
            <StatusWord status={incident.status} />
          </span>
        }
        actions={<RefreshButton />}
      />

      <dl className="sec-facts" aria-label={t("incident.facts")}>
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <div className="ains-two sec-record">
        <div className="ains-side">
          <section aria-labelledby="sec-reason">
            <SectionHead id="sec-reason" title={t("incident.why")} note={t("incident.whyNote")} />
            <p className="sec-prose">{incident.detectionReason ?? t("incident.noReason")}</p>
            {/* The same sentence the Telegram alert carries. */}
            <p className="ains-note">
              <strong>{t("incident.next")}</strong> {incidentCopy(incident.type).nextStep[locale === "km" ? "km" : "en"]}
            </p>
            <dl className="sec-pairs">
              <div>
                <dt>{t("incident.fingerprint")}</dt>
                <dd className="sec-code">{incident.fingerprint}</dd>
              </div>
              {incident.runbook && (
                <div>
                  <dt>{t("incident.runbook")}</dt>
                  <dd className="sec-code">{incident.runbook}</dd>
                </div>
              )}
              {incident.parentReference && (
                <div>
                  <dt>{t("incident.childOf")}</dt>
                  <dd>
                    <Link href={`${INCIDENTS}/${incident.parentReference}`} className="sec-ref">
                      {incident.parentReference}
                    </Link>
                    . {incident.alertCount === 0 ? t("incident.childQuiet") : t("incident.childLinked")}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section aria-labelledby="sec-attacker">
            <SectionHead id="sec-attacker" title={t("incident.attacker")} note={t("incident.attackerNote")} />
            {incident.profile ? (
              <dl className="sec-pairs">
                {attackerFacts(incident.profile, incident.type, t).map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="adm-meta">{t("incident.noAttacker")}</p>
            )}
          </section>

          {children.length > 0 && (
            <section aria-labelledby="sec-children">
              <SectionHead id="sec-children" title={t("incident.children")} note={t("incident.childrenNote")} />
              <ul className="ains-list">
                {children.map((child) => (
                  <li key={child.id}>
                    <div className="min-w-0">
                      <Link href={`${INCIDENTS}/${child.reference}`} className="adm-title sec-name">
                        {child.title}
                      </Link>
                      <p className="adm-meta">{child.reference}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="ains-side">
          <IncidentActions
            reference={incident.reference}
            status={incident.status}
            silencedUntil={incident.silencedUntil}
            silenced={incident.silenced}
            initialAction={initialAction}
            blocking={blocking}
          />

          <section aria-labelledby="sec-sent">
            <SectionHead id="sec-sent" title={t("incident.deliveries")} note={t("incident.deliveriesNote")} />
            {deliveries.length === 0 ? (
              <p className="adm-meta">{incident.quiet ? t("incident.quiet") : t("incident.below")}</p>
            ) : (
              <ul className="ains-list">
                {deliveries.map((sent, index) => (
                  <li key={index}>
                    <div className="min-w-0">
                      <p>{t("incident.via", { kind: named("kind", sent.kind), channel: named("channel", sent.channel) })}</p>
                      <p className="adm-meta">
                        {[when(sent.createdAt), sent.errorClass, sent.attempt > 1 && t("incident.attempt", { n: sent.attempt })]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <Word tone={sent.status === "sent" ? "ok" : sent.status === "failed" ? "bad" : "plain"}>
                      {named("delivery", sent.status)}
                    </Word>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="sec-history">
            <SectionHead id="sec-history" title={t("incident.history")} note={t("incident.historyNote")} />
            {audit.length === 0 ? (
              <p className="adm-meta">{t("incident.noHistory")}</p>
            ) : (
              <ul className="ains-list">
                {audit.map((entry, index) => (
                  <li key={index}>
                    <div className="min-w-0">
                      <p>{named("action", entry.action.replace(/^security_incident\./, ""))}</p>
                      <p className="adm-meta">
                        {when(entry.createdAt)} ·{" "}
                        {entry.adminId ? t("incident.admin", { id: entry.adminId.slice(0, 8) }) : t("incident.system")}
                      </p>
                      {typeof entry.metadata?.note === "string" && <p className="sec-quote">{entry.metadata.note}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {incident.recoveredAt && (
            <section aria-labelledby="sec-recovery">
              <SectionHead id="sec-recovery" title={t("incident.recovery")} />
              <p>{t("incident.recovered", { when: when(incident.recoveredAt) })}</p>
              <p className="adm-meta">{t("incident.recoveryNote")}</p>
            </section>
          )}
        </div>
      </div>

      <section aria-labelledby="sec-evidence" className="ains-row">
        <SectionHead
          id="sec-evidence"
          title={t("incident.events")}
          note={t("incident.eventsNote", { shown: number(events.length), total: number(incident.eventCount) })}
        >
          <Link href={`/admin/security/events?incidentId=${incident.id}`} className="adm-link">
            {t("incident.explorer")}
          </Link>
        </SectionHead>
        {events.length === 0 ? (
          <p className="ains-none">{t("incident.noEvents")}</p>
        ) : (
          <div className="ains-overflow">
            <table className="adm-table ains-table sec-table sec-events">
              <caption className="sr-only">{t("incident.events")}</caption>
              <thead>
                <tr>
                  {(["when", "type", "where", "client", "result", "request", "detail"] as const).map((key) => (
                    <th key={key} scope="col">
                      {t(`col.${key}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id}>
                    <td data-label={t("col.when")}>{when(event.occurredAt)}</td>
                    <td>
                      <span className="adm-title">{named("type", event.type)}</span>
                      <code className="sec-code">{event.type}</code>
                    </td>
                    <td data-label={t("col.where")}>
                      <span className="sec-code">{event.where}</span>
                    </td>
                    <td data-label={t("col.client")}>
                      <span className="sec-code">{event.client ?? "—"}</span>
                      {(event.uaFamily || event.country) && (
                        <span className="adm-meta sec-inline"> {[event.uaFamily, event.country].filter(Boolean).join(" · ")}</span>
                      )}
                    </td>
                    <td data-label={t("col.result")}>
                      <ResultWord result={event.result} />
                    </td>
                    <td data-label={t("col.request")}>
                      <span className="sec-code">{event.requestId ?? "—"}</span>
                    </td>
                    <td data-label={t("col.detail")}>{event.detail ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/** The facts of the Telegram alert (`profileFacts`), in the reader's language. */
function attackerFacts(
  profile: AttackerProfile,
  type: string,
  t: Awaited<ReturnType<typeof getTranslations<"adminSecurityConsole">>>,
): [string, string][] {
  const facts: [string, string][] = [];
  if (profile.distinctClients > 0) {
    facts.push([
      t("fact.clients"),
      profile.topClientShare !== null && profile.topClientHandle
        ? t("fact.clientsTop", { count: profile.distinctClients, share: formatShare(profile.topClientShare), handle: profile.topClientHandle })
        : t("fact.clientsValue", { count: profile.distinctClients }),
    ]);
  }
  facts.push([t("fact.rate"), t("fact.rateValue", { peak: formatRate(profile.peakPerMinute), average: formatRate(profile.avgPerMinute) })]);
  if (profile.uaFamilies.length) {
    facts.push([t("fact.agents"), profile.uaFamilies.map((f) => `${f.label} ${formatShare(f.share)}`).join(", ")]);
  }
  if (profile.countries.length) {
    facts.push([t("fact.origin"), profile.countries.map((c) => `${c.code} ${formatShare(c.share)}`).join(", ")]);
  }
  facts.push([t("fact.pattern"), t(`fact.${profile.pattern}`)]);
  facts.push([
    t("fact.refused"),
    t(refusedByLimiter(type) ? "fact.byLimiter" : "fact.byControl", { share: formatShare(profile.refusedShare) }),
  ]);
  return facts;
}
