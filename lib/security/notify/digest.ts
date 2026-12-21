/**
 * The daily and weekly security digest (plan 2.1): what the numbers mean and
 * how they read.
 *
 * PURE, like format.ts: rows in, one message out. `digest-run.ts` does the
 * reading and sending.
 *
 * ── Why it exists ───────────────────────────────────────────────────────────
 * Sev 3 and Sev 4 incidents are never pushed (docs/ALERT-CATALOG.md), so
 * before this they were visible only to someone who opened the console. The
 * digest names every one of them, once, at 08:00. It is also the proof of life
 * for the alert channel: a morning without a digest means something is broken,
 * so it is sent on quiet days too.
 *
 * ── Privacy ─────────────────────────────────────────────────────────────────
 * Counts, severities, route shapes, incident references and titles, and the
 * same closed-vocabulary client summary the alerts use. No client handles: a
 * handle from yesterday matches nothing today.
 */

import type { AlertLanguage } from "../config";
import { isLive, type IncidentStatus } from "../incident-policy";
import { routeScope, type Severity } from "../model";
import type { AttackerProfile } from "../profile";
import {
  escapeAttribute,
  escapeHtml,
  formatDuration,
  PATTERN_LABEL,
  row,
  TELEGRAM_MAX_LENGTH,
  type Bilingual,
} from "./format";

const DAY_MS = 86_400_000;
/** Cambodia is UTC+7 all year. */
const PP_OFFSET_MS = 7 * 3_600_000;

/** Midnight in Phnom Penh, at or before `at` (epoch ms). */
export function ppDayStart(at: number): number {
  return Math.floor((at + PP_OFFSET_MS) / DAY_MS) * DAY_MS - PP_OFFSET_MS;
}

/** Monday's digest carries the week that ended on Sunday. */
export function isWeeklyDigestDay(at: number): boolean {
  return new Date(ppDayStart(at) + PP_OFFSET_MS).getUTCDay() === 1;
}

export interface DigestIncident {
  id: string;
  reference: string;
  type: string;
  title: string;
  fingerprint: string;
  severity: Severity;
  status: IncidentStatus;
  eventCount: number;
  firstSeen: number;
  acknowledgedAt: number | null;
  /** Acknowledged, silenced, or any other audited action by a person. */
  operatorAction: boolean;
  profile: AttackerProfile | null;
}

export interface DigestEvent {
  where: string;
  result: string;
  count: number;
}

export interface DigestInput {
  /** When the digest is being sent. Decides the day it covers. */
  now: number;
  /** Incidents first seen in the last day; on a weekly day, the last two weeks. */
  incidents: DigestIncident[];
  /** Every incident still live now, however old. */
  open: DigestIncident[];
  /** Yesterday's events. */
  events: DigestEvent[];
  /** The event read hit its row cap, so event counts are a lower bound. */
  eventsTruncated: boolean;
  deliveries: { sent: number; failed: number };
  retuneThreshold: number;
  baseUrl: string;
  language: AlertLanguage;
}

/** Labels. `both` uses English labels under a Khmer first line, as alerts do. */
export const DIGEST_WORDS = {
  title: { en: "Security digest", km: "សេចក្ដីសង្ខេបសុវត្ថិភាព" }, // REVIEW: Khmer wording
  summaryNone: { en: "No new incidents yesterday", km: "ម្សិលមិញគ្មានឧប្បត្តិហេតុថ្មីទេ" }, // REVIEW: Khmer wording
  summarySome: { en: "New incidents yesterday", km: "ឧប្បត្តិហេតុថ្មីម្សិលមិញ" }, // REVIEW: Khmer wording
  Yesterday: { en: "Yesterday", km: "ម្សិលមិញ" }, // REVIEW: Khmer wording
  "Most targeted": { en: "Most targeted", km: "ផ្នែកដែលរងច្រើនជាងគេ" }, // REVIEW: Khmer wording
  "Top pattern": { en: "Top pattern", km: "លំនាំចម្បង" }, // REVIEW: Khmer wording
  "Events recorded": { en: "Events recorded", km: "ព្រឹត្តិការណ៍ដែលបានកត់ត្រា" }, // REVIEW: Khmer wording
  "Still open": { en: "Still open", km: "នៅបើក" }, // REVIEW: Khmer wording
  "Alert health": { en: "Alert health", km: "ស្ថានភាពការជូនដំណឹង" }, // REVIEW: Khmer wording
  "Sev 3 and 4": { en: "Sev 3 and 4", km: "Sev 3 និង 4" }, // REVIEW: Khmer wording
  "Last 7 days": { en: "Last 7 days", km: "7 ថ្ងៃចុងក្រោយ" }, // REVIEW: Khmer wording
  "Time to acknowledge": { en: "Time to acknowledge", km: "រយៈពេលមុនទទួលស្គាល់" }, // REVIEW: Khmer wording
  "Consider retuning": { en: "Consider retuning", km: "គួរកែកម្រិតកំណត់" }, // REVIEW: Khmer wording
  openConsole: { en: "Open console", km: "បើកកុងសូល" }, // REVIEW: Khmer wording
} satisfies Record<string, Bilingual>;

type DigestWord = keyof typeof DIGEST_WORDS;

const SEVERITIES: Severity[] = [1, 2, 3, 4];
/** Room for the clamp and for anything Telegram counts differently. */
const LENGTH_BUDGET = TELEGRAM_MAX_LENGTH - 96;

const n = (value: number) => value.toLocaleString("en-US");
const plural = (count: number, one: string) => `${n(count)} ${one}${count === 1 ? "" : "s"}`;

/** "Sev 2: 1, Sev 3: 3" — severities with none are left out. */
function bySeverity(incidents: DigestIncident[]): string {
  return SEVERITIES.map((s) => [s, incidents.filter((i) => i.severity === s).length] as const)
    .filter(([, count]) => count > 0)
    .map(([s, count]) => `Sev ${s}: ${count}`)
    .join(", ");
}

/**
 * The routes with the most refused or failed requests. Refused and failed are
 * named separately because they mean different things: a control that held, and
 * something that did not work.
 */
export function topRoutes(events: DigestEvent[], limit = 3): string[] {
  const routes = new Map<string, { blocked: number; failed: number }>();
  for (const e of events) {
    // Module names ("lib/rate-limit") are where the app noticed something
    // about itself, not somewhere a client went.
    if (!e.where.startsWith("/") || (e.result !== "blocked" && e.result !== "failed")) continue;
    const key = routeScope(e.where);
    const entry = routes.get(key) ?? { blocked: 0, failed: 0 };
    entry[e.result] += e.count;
    routes.set(key, entry);
  }
  return [...routes.entries()]
    .sort((a, b) => b[1].blocked + b[1].failed - (a[1].blocked + a[1].failed) || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([route, c]) => {
      const parts = [
        ...(c.blocked ? [`${n(c.blocked)} refused`] : []),
        ...(c.failed ? [`${n(c.failed)} failed`] : []),
      ];
      return `${route} (${parts.join(", ")})`;
    });
}

/** "one bot (concentrated), python-requests, 3 clients" from the busiest incident. */
function topPattern(incidents: DigestIncident[]): string | null {
  const busiest = incidents
    .filter((i) => i.profile && i.profile.pattern !== "unknown")
    .sort((a, b) => b.eventCount - a.eventCount)[0];
  const profile = busiest?.profile;
  if (!profile) return null;
  return [
    PATTERN_LABEL[profile.pattern],
    ...(profile.uaFamilies[0] ? [profile.uaFamilies[0].label] : []),
    plural(profile.distinctClients, "client"),
  ].join(", ");
}

export interface RetuneCandidate {
  title: string;
  count: number;
  reference: string;
}

/**
 * Alerts that fired MORE than `threshold` times with nobody acting on any of
 * them (ALERT-CATALOG hygiene rule 5). Grouped by fingerprint, which is the
 * rule plus the route: the thing an operator would actually retune.
 */
export function retuneCandidates(incidents: DigestIncident[], threshold: number): RetuneCandidate[] {
  const groups = new Map<string, DigestIncident[]>();
  for (const i of incidents) groups.set(i.fingerprint, [...(groups.get(i.fingerprint) ?? []), i]);
  return [...groups.values()]
    .filter((group) => group.length > threshold && !group.some((i) => i.operatorAction))
    .sort((a, b) => b.length - a.length)
    .map((group) => {
      const latest = group.reduce((a, b) => (b.firstSeen > a.firstSeen ? b : a));
      return { title: latest.title, count: group.length, reference: latest.reference };
    });
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function weekLines(input: DigestInput, label: (key: DigestWord, value: string) => string): string[] {
  const end = ppDayStart(input.now);
  const inRange = (from: number, to: number) =>
    input.incidents.filter((i) => i.firstSeen >= from && i.firstSeen < to);
  const week = inRange(end - 7 * DAY_MS, end);
  const before = inRange(end - 14 * DAY_MS, end - 7 * DAY_MS);
  const eventsIn = (list: DigestIncident[]) => list.reduce((sum, i) => sum + i.eventCount, 0);
  const change = (now: number, then: number) => `${n(now)} (the week before: ${n(then)})`;

  const severity = bySeverity(week);
  const lines = [
    label(
      "Last 7 days",
      `incidents ${change(week.length, before.length)}${severity ? `, ${severity}` : ""} · ` +
        `events in incidents ${change(eventsIn(week), eventsIn(before))}`,
    ),
  ];

  const waits = week.filter((i) => i.acknowledgedAt !== null).map((i) => i.acknowledgedAt! - i.firstSeen);
  const wait = median(waits);
  if (wait !== null) {
    lines.push(label("Time to acknowledge", `median ${formatDuration(wait)} (${plural(waits.length, "incident")})`));
  }

  const candidates = retuneCandidates(week, input.retuneThreshold);
  if (candidates.length) {
    lines.push(
      label("Consider retuning", `fired more than ${input.retuneThreshold} times this week and nobody acted`),
      ...candidates
        .slice(0, 5)
        .map((c) => `• ${escapeHtml(`${c.title}: ${c.count} times, latest ${c.reference}`)}`),
    );
  }
  return lines;
}

/** One line per incident, and an honest count of what did not fit. */
function list(incidents: DigestIncident[], max: number, describe: (i: DigestIncident) => string): string[] {
  const shown = incidents.slice(0, max).map((i) => `• ${escapeHtml(describe(i))}`);
  const hidden = incidents.length - shown.length;
  return hidden > 0 ? [...shown, `• and ${n(hidden)} more in the console`] : shown;
}

function render(input: DigestInput, maxList: number): string {
  const { language } = input;
  const word = (key: DigestWord) => DIGEST_WORDS[key][language === "km" ? "km" : "en"];
  const label = (key: DigestWord, value: string) => row(word(key), value);

  const end = ppDayStart(input.now);
  const yesterday = input.incidents.filter((i) => i.firstSeen >= end - DAY_MS && i.firstSeen < end);
  const stillOpen = yesterday.filter((i) => isLive(i.status)).length;
  const lowPriority = yesterday.filter((i) => i.severity >= 3);
  const routes = topRoutes(input.events);
  const pattern = topPattern(yesterday);
  const recorded = input.events.reduce((sum, e) => sum + e.count, 0);
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Phnom_Penh",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(input.now));

  const outcome =
    stillOpen === 0
      ? "none still open"
      : `${stillOpen} still open`;

  return [
    ...(language === "en"
      ? []
      : [
          `📊 ${DIGEST_WORDS.title.km}៖ ${
            yesterday.length
              ? `${DIGEST_WORDS.summarySome.km} ${yesterday.length}`
              : DIGEST_WORDS.summaryNone.km
          }`,
        ]),
    `📊 <b>${escapeHtml(word("title"))}</b> — ${escapeHtml(date)}`,
    "",
    label(
      "Yesterday",
      yesterday.length
        ? `${plural(yesterday.length, "new incident")} (${bySeverity(yesterday)}) · ${outcome}`
        : "no new incidents",
    ),
    label("Events recorded", `${n(recorded)}${input.eventsTruncated ? "+ (more than one read could load)" : ""}`),
    ...(routes.length ? [label("Most targeted", routes.join(", "))] : []),
    ...(pattern ? [label("Top pattern", pattern)] : []),
    ...(lowPriority.length
      ? [
          "",
          `<b>${escapeHtml(word("Sev 3 and 4"))}</b>`,
          ...list(
            lowPriority,
            maxList,
            (i) => `${i.reference} Sev ${i.severity}: ${i.title} (${plural(i.eventCount, "event")}, ${i.status})`,
          ),
        ]
      : []),
    "",
    ...(input.open.length
      ? [
          `<b>${escapeHtml(word("Still open"))}</b>`,
          ...list(input.open, Math.min(maxList, 10), (i) => `${i.reference} Sev ${i.severity}: ${i.title} (${i.status})`),
        ]
      : [label("Still open", "nothing")]),
    "",
    label("Alert health", `${n(input.deliveries.sent)} sent, ${n(input.deliveries.failed)} failed`),
    ...(isWeeklyDigestDay(input.now) ? ["", ...weekLines(input, label)] : []),
    "",
    `🔗 <a href="${escapeAttribute(`${input.baseUrl.replace(/\/$/, "")}/admin/security`)}">${escapeHtml(word("openConsole"))}</a>`,
  ].join("\n");
}

/**
 * The digest message. Lists are shortened until the whole message fits:
 * cutting the finished text instead would drop the end of it, which is where
 * the alert health and the console link are.
 */
export function buildDigestMessage(input: DigestInput): string {
  for (const max of [40, 25, 15, 8, 4]) {
    const text = render(input, max);
    if (text.length <= LENGTH_BUDGET) return text;
  }
  return render(input, 0);
}
