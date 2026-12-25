import type { ReactNode } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ShieldCheck } from "lucide-react";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import { dateTimeFormat, numberFormat } from "@/components/admin/dashboard/formatters";
import type { Severity } from "@/lib/security/model";
import type { IncidentStatus } from "@/lib/security/incident-policy";
import type { ServiceStatus } from "@/lib/admin/security-console";
import RefreshButton from "./RefreshButton";
import "@/app/admin-insights.css";
import "@/app/admin-security.css";

/**
 * Shared presentation for the security pages. Everything here renders on the
 * server, so the `adminSecurityConsole` texts (what each detector watches, how
 * risk is scored) stay out of the messages every admin page sends to the
 * browser. The few words a browser part needs are in `adminSecurity`.
 *
 * COLOUR IS NEVER THE ONLY CHANNEL: every severity, status and service state
 * is a word first.
 */

type Tone = "bad" | "wait" | "go" | "ok" | "plain";

export function Word({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`adm-word adm-word--${tone}`}>{children}</span>;
}

const SEVERITY_TONE: Record<Severity, Tone> = { 1: "bad", 2: "wait", 3: "go", 4: "plain" };

/** The word, and the number the Telegram alerts and the runbooks use. */
export function SeverityWord({ severity }: { severity: Severity }) {
  const t = useTranslations("adminSecurityConsole");
  return (
    <span className="sec-level">
      <Word tone={SEVERITY_TONE[severity]}>{t(`severity.${severity}`)}</Word> <small>{t("sev", { n: severity })}</small>
    </span>
  );
}

const STATUS_TONE: Record<IncidentStatus, Tone> = {
  detected: "go",
  open: "bad",
  acknowledged: "wait",
  investigating: "wait",
  mitigating: "wait",
  recovered: "ok",
  closed: "plain",
};

export function StatusWord({ status }: { status: IncidentStatus }) {
  const t = useTranslations("adminSecurityConsole.status");
  return <Word tone={STATUS_TONE[status] ?? "plain"}>{t.has(status) ? t(status) : status}</Word>;
}

/** Something that got through is the outcome to look at; a refusal is not. */
export function ResultWord({ result }: { result: string }) {
  const t = useTranslations("adminSecurityConsole.result");
  return <Word tone={result === "success" ? "bad" : "plain"}>{t.has(result) ? t(result) : result}</Word>;
}

/**
 * Risk as a number plus its band, always together. The number alone invites
 * false precision; the band alone loses the order someone triages by.
 */
export function Risk({ score }: { score: number }) {
  const t = useTranslations("adminSecurityConsole");
  const band = score >= 80 ? "critical" : score >= 60 ? "high" : score >= 30 ? "medium" : "low";
  const tone: Tone = score >= 80 ? "bad" : score >= 60 ? "wait" : score >= 30 ? "go" : "plain";
  return (
    <span className="sec-risk">
      <b>{score}</b>
      <small>/100</small> <Word tone={tone}>{t(`band.${band}`)}</Word>
    </span>
  );
}

const SERVICE_TONE: Record<ServiceStatus["state"], Tone> = {
  ok: "ok",
  degraded: "wait",
  down: "bad",
  // Never "working": a signal we do not have is not a signal that is fine.
  unknown: "wait",
  not_configured: "plain",
};

export function ServiceList({ services }: { services: ServiceStatus[] }) {
  const t = useTranslations("adminSecurityConsole");
  return (
    <ul className="ains-list">
      {services.map((service) => (
        <li key={service.name}>
          <div className="min-w-0">
            <p className="adm-title">{t(`service.${service.name}`)}</p>
            <p className="adm-meta">{t(`service.detail.${service.detail}`, service.values)}</p>
          </div>
          <Word tone={SERVICE_TONE[service.state]}>{t(`health.${service.state}`)}</Word>
        </li>
      ))}
    </ul>
  );
}

/** Dates, durations and names of stored values, in the reader's language. */
export function useSecurityWords() {
  const t = useTranslations("adminSecurityConsole");
  const locale = useLocale();
  return securityWords(t, locale);
}

type ConsoleTexts = ReturnType<typeof useTranslations<"adminSecurityConsole">>;

export function securityWords(t: ConsoleTexts, locale: string) {
  const nf = numberFormat(locale);
  // Cambodia is UTC+7 year-round; responders read local time.
  const when = dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  /** A value the database holds; a new one shows as it is stored. */
  const named = (group: "type" | "area_name" | "category" | "actor" | "kind" | "channel" | "delivery" | "action", key: string) =>
    t.has(`${group}.${key}` as never) ? t(`${group}.${key}` as never) : key;
  return {
    number: (value: number) => nf.format(value),
    when(iso: string | null | undefined): string {
      const at = iso ? Date.parse(iso) : NaN;
      return Number.isNaN(at) ? "—" : when.format(at);
    },
    duration(ms: number): string {
      const total = Math.max(0, Math.round(ms / 1000));
      const [days, hours, minutes] = [Math.floor(total / 86400), Math.floor((total % 86400) / 3600), Math.floor((total % 3600) / 60)];
      if (days) return t("duration.d", { a: days, b: hours });
      if (hours) return t("duration.h", { a: hours, b: minutes });
      if (minutes) return t("duration.m", { a: minutes, b: total % 60 });
      return t("duration.s", { a: total });
    },
    named,
  };
}

export type SecurityTab = "overview" | "incidents" | "events" | "watched";

/** The band and the tabs every security page starts with. */
export function SecurityFrame({
  title,
  lead,
  tab,
  open,
  figures,
  children,
}: {
  title: string;
  lead: string;
  tab: SecurityTab;
  /** How many incidents are open, when it could be read. */
  open?: number;
  figures?: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("adminSecurityConsole");
  const { number } = useSecurityWords();
  return (
    <div className="adm-page ains sec">
      <PageHeader
        title={title}
        description={lead}
        actions={
          <>
            <RefreshButton />
            <Link href="/admin/logs" className="adm-btn bg-brand">
              <ShieldCheck aria-hidden="true" />
              {t("logs")}
            </Link>
          </>
        }
      />
      {figures}
      <PageTabs
        label={t("tabs.label")}
        active={tab}
        format={number}
        tabs={[
          { key: "overview", label: t("tabs.overview"), href: "/admin/security" },
          { key: "incidents", label: t("tabs.incidents"), href: "/admin/security/incidents", count: open },
          { key: "events", label: t("tabs.events"), href: "/admin/security/events" },
          { key: "watched", label: t("tabs.watched"), href: "/admin/security?view=watched" },
        ]}
      />
      {children}
    </div>
  );
}

export type SearchParams = Record<string, string | string[] | undefined>;

/** A repeated ?x=1&x=2 keeps the first. */
export function one(params: SearchParams, key: string): string | undefined {
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

export function flatten(params: SearchParams): Record<string, string | undefined> {
  return Object.fromEntries(Object.keys(params).map((key) => [key, one(params, key)]));
}

/** The address of a list with some of its parameters changed; page 1 again. */
export function hrefWith(base: string, params: SearchParams, changes: Record<string, string | undefined>): string {
  const next = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...flatten(params), page: undefined, ...changes })) if (value) next.set(key, value);
  const query = next.toString();
  return query ? `${base}?${query}` : base;
}

/** Limits that come from a link and have no dropdown: said, and removable. */
export function LinkLimits({ base, params }: { base: string; params: SearchParams }) {
  const t = useTranslations("adminSecurityConsole.filter");
  const { when } = useSecurityWords();
  const [from, to] = [one(params, "from"), one(params, "to")];
  const limits: { key: string; text: string; off: Record<string, undefined> }[] = [];
  if (from || to) {
    limits.push({
      key: "dates",
      text: from && to ? t("onlyDates", { from: when(from), to: when(to) }) : from ? t("onlyFrom", { from: when(from) }) : t("onlyTo", { to: when(to) }),
      off: { from: undefined, to: undefined },
    });
  }
  if (one(params, "incidentId")) limits.push({ key: "incident", text: t("onlyIncident"), off: { incidentId: undefined } });
  const request = one(params, "requestId");
  if (request) limits.push({ key: "request", text: t("onlyRequest", { id: request.slice(0, 100) }), off: { requestId: undefined } });
  return limits.map((limit) => (
    <p key={limit.key} className="ains-note sec-limit">
      {limit.text}{" "}
      <Link href={hrefWith(base, params, limit.off)} className="adm-link">
        {t("remove")}
      </Link>
    </p>
  ));
}
