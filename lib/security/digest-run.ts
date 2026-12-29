import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { SITE_URL } from "@/lib/seo/site";
import { serverSupabaseUrl } from "@/lib/supabase/origin";
import {
  alertingEnabled,
  alertLanguage,
  detectionMaxEvents,
  digestEnabled,
  digestRetuneThreshold,
} from "./config";
import { LIVE_STATUSES, type IncidentStatus } from "./incident-policy";
import { incidentType } from "./incidents";
import type { Severity } from "./model";
import {
  buildDigestMessage,
  isWeeklyDigestDay,
  ppDayStart,
  type DigestEvent,
  type DigestIncident,
} from "./notify/digest";
import { sendSecurityMessage } from "./notify/telegram";
import { fetchAllPages, type PageResult } from "./paginate";
import { readProfile } from "./profile";

/**
 * Reads the numbers for the digest, sends it once, and says what happened.
 *
 * ── Once a day ──────────────────────────────────────────────────────────────
 * Two schedulers call this (the box's timer at 08:00 and GitHub's backstop
 * half an hour later). A `digest` row with status `sent` since midnight in
 * Phnom Penh means today's is done, and the check runs BEFORE anything is
 * read or sent. A failed send leaves no such row, so the backstop retries it.
 * `running` covers the remaining gap: two calls to one container at once.
 *
 * ── Never a reassuring lie ──────────────────────────────────────────────────
 * Any failed read throws, which the route turns into a 500. "No incidents
 * yesterday" and "the database did not answer" must not look the same.
 */

const DAY_MS = 86_400_000;
/** Incident and delivery rows: far above a real fortnight, still bounded. */
const MAX_ROWS = 10_000;

export type DigestOutcome =
  | { sent: true; weekly: boolean; incidents: number }
  | {
      sent: false;
      reason: "already_sent" | "disabled" | "no_credentials" | "delivery_failed";
    };

let running: Promise<DigestOutcome> | null = null;

export function runSecurityDigest(now = Date.now()): Promise<DigestOutcome> {
  running ??= digest(now).finally(() => {
    running = null;
  });
  return running;
}

type IncidentRow = {
  id: string;
  reference: string;
  fingerprint: string;
  category: string;
  title: string;
  severity: number;
  status: string;
  event_count: number;
  first_seen: string;
  acknowledged_at: string | null;
  metadata: Record<string, unknown> | null;
};

const INCIDENT_COLUMNS =
  "id,reference,fingerprint,category,title,severity,status,event_count,first_seen,acknowledged_at,metadata";

async function digest(now: number): Promise<DigestOutcome> {
  if (!digestEnabled() || !alertingEnabled()) return { sent: false, reason: "disabled" };

  const url = serverSupabaseUrl();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase is not configured");
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const today = ppDayStart(now);
  if (await alreadySent(db, today)) return { sent: false, reason: "already_sent" };

  const weekly = isWeeklyDigestDay(now);
  const yesterday = today - DAY_MS;
  const [incidentRows, openRows, events, deliveries] = await Promise.all([
    incidentsBetween(db, weekly ? today - 14 * DAY_MS : yesterday, today),
    liveIncidents(db),
    eventsBetween(db, yesterday, today),
    deliveriesBetween(db, yesterday, today),
  ]);
  const acted = await incidentsActedOn(db, incidentRows.map((r) => r.id));

  const text = buildDigestMessage({
    now,
    incidents: incidentRows.map((r) => toDigestIncident(r, acted)),
    open: openRows.map((r) => toDigestIncident(r, acted)),
    events: events.rows,
    eventsTruncated: events.truncated,
    deliveries,
    retuneThreshold: digestRetuneThreshold(),
    baseUrl: SITE_URL,
    language: alertLanguage(),
  });

  const result = await sendSecurityMessage(text, { kind: "digest", reference: "digest" });
  if (result.status === "sent") return { sent: true, weekly, incidents: incidentRows.length };
  return { sent: false, reason: result.status === "skipped" ? "no_credentials" : "delivery_failed" };
}

function toDigestIncident(row: IncidentRow, acted: Set<string>): DigestIncident {
  return {
    id: row.id,
    reference: row.reference,
    type: incidentType(row),
    title: row.title,
    fingerprint: row.fingerprint,
    severity: row.severity as Severity,
    status: row.status as IncidentStatus,
    eventCount: row.event_count,
    firstSeen: Date.parse(row.first_seen),
    acknowledgedAt: row.acknowledged_at ? Date.parse(row.acknowledged_at) : null,
    operatorAction: row.acknowledged_at !== null || acted.has(row.id),
    profile: readProfile(row.metadata?.profile),
  };
}

async function alreadySent(db: SupabaseClient, since: number): Promise<boolean> {
  const { data, error } = await db
    .from("alert_deliveries")
    .select("id")
    .eq("kind", "digest")
    .eq("status", "sent")
    .gte("created_at", new Date(since).toISOString())
    .limit(1);
  // Unknown is not "no": sending without knowing is how a chat gets two.
  if (error) throw new Error(`alert_deliveries read failed: ${error.message}`);
  return (data ?? []).length > 0;
}

/** Every row of one query, or a thrown error. */
async function readAll<T>(
  what: string,
  page: (from: number, to: number) => PromiseLike<unknown>,
  max = MAX_ROWS,
): Promise<{ rows: T[]; truncated: boolean }> {
  const { data, error, truncated } = await fetchAllPages<T>(
    page as (from: number, to: number) => PromiseLike<PageResult<T>>,
    max,
  );
  if (error) throw new Error(`${what} read failed: ${error.message}`);
  return { rows: data ?? [], truncated };
}

async function incidentsBetween(db: SupabaseClient, from: number, to: number): Promise<IncidentRow[]> {
  const { rows } = await readAll<IncidentRow>("security_incidents", (a, b) =>
    db
      .from("security_incidents")
      .select(INCIDENT_COLUMNS)
      .gte("first_seen", new Date(from).toISOString())
      .lt("first_seen", new Date(to).toISOString())
      .order("severity", { ascending: true })
      .order("first_seen", { ascending: true })
      .order("id", { ascending: true })
      .range(a, b),
  );
  return rows;
}

async function liveIncidents(db: SupabaseClient): Promise<IncidentRow[]> {
  const { rows } = await readAll<IncidentRow>("security_incidents", (a, b) =>
    db
      .from("security_incidents")
      .select(INCIDENT_COLUMNS)
      .in("status", LIVE_STATUSES as unknown as string[])
      .order("severity", { ascending: true })
      .order("first_seen", { ascending: true })
      .order("id", { ascending: true })
      .range(a, b),
  );
  return rows;
}

async function eventsBetween(
  db: SupabaseClient,
  from: number,
  to: number,
): Promise<{ rows: DigestEvent[]; truncated: boolean }> {
  const { rows, truncated } = await readAll<{ location: string; result: string; event_count: number }>(
    "security_events",
    (a, b) =>
      db
        .from("security_events")
        .select("location,result,event_count")
        .gte("occurred_at", new Date(from).toISOString())
        .lt("occurred_at", new Date(to).toISOString())
        .order("occurred_at", { ascending: true })
        .order("id", { ascending: true })
        .range(a, b),
    detectionMaxEvents(),
  );
  return { rows: rows.map((r) => ({ where: r.location, result: r.result, count: r.event_count })), truncated };
}

async function deliveriesBetween(
  db: SupabaseClient,
  from: number,
  to: number,
): Promise<{ sent: number; failed: number }> {
  const { rows } = await readAll<{ status: string }>("alert_deliveries", (a, b) =>
    db
      .from("alert_deliveries")
      .select("status")
      .gte("created_at", new Date(from).toISOString())
      .lt("created_at", new Date(to).toISOString())
      .order("id", { ascending: true })
      .range(a, b),
  );
  const count = (status: string) => rows.filter((r) => r.status === status).length;
  return { sent: count("sent"), failed: count("failed") };
}

/** Which of these incidents a person did something about, from the audit log. */
async function incidentsActedOn(db: SupabaseClient, ids: string[]): Promise<Set<string>> {
  const acted = new Set<string>();
  // Chunked because the ids travel in the URL, which the gateway caps at 8 KB.
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const { rows } = await readAll<{ target_id: string | null }>("admin_audit_log", (a, b) =>
      db
        .from("admin_audit_log")
        .select("target_id")
        .eq("target_table", "security_incidents")
        .in("target_id", chunk)
        .order("id", { ascending: true })
        .range(a, b),
    );
    for (const r of rows) if (r.target_id) acted.add(r.target_id);
  }
  return acted;
}
