import "server-only";
import { activeBlockUntil } from "./blocks";
import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { serverSupabaseUrl } from "@/lib/supabase/origin";
import { logSecurityEvent } from "@/lib/security-log";
import { fetchAllPages, type PageResult } from "./paginate";
import {
  correlate,
  detect,
  parentSuppressor,
  spikeSuppressor,
  suppressorFor,
  type Baseline,
  type Finding,
  type SecurityEventRecord,
} from "./detect";
import {
  decideAlert,
  decideRecovery,
  isLive,
  LIVE_STATUSES,
  mergeFinding,
  type IncidentSnapshot,
  type IncidentStatus,
} from "./incident-policy";
import {
  alertPipelineFailureThreshold,
  detectionLookbackMinutes,
  detectionMaxEvents,
} from "./config";
import { flush as flushSecurityEvents } from "./sink";
import {
  editIncident,
  notifyIncident,
  notifyPipelineDegraded,
  notifyRecovery,
  renderIncident,
  type IncidentNotification,
} from "./notify/telegram";
import type { RelatedIncident } from "./notify/format";
import { readProfile } from "./profile";
import type { ActorType, EventResult, SecurityEventType, Severity } from "./model";

/**
 * The incident engine — the server-only orchestration that turns persisted
 * events into deduplicated, notified, recoverable incidents.
 *
 * It holds NO policy. Detection lives in `detect.ts`, lifecycle and alert
 * decisions in `incident-policy.ts`, thresholds in `config.ts`, message text in
 * `notify/format.ts` — all pure and unit-tested. This file only reads rows,
 * calls those functions, writes rows, and sends.
 *
 * ── Concurrency ─────────────────────────────────────────────────────────────
 * Two passes can overlap (a 5-minute cron against a pass that runs long, or a
 * manual run beside the schedule). Correctness does not depend on them not
 * overlapping: the partial unique index in migration 0127 makes "at most one
 * live incident per fingerprint" a database guarantee, so the worst case is a
 * duplicate-key error that this code treats as "someone else opened it" and
 * re-reads. That is deliberately not solved with an application lock, which
 * would be a second source of truth that can drift.
 */

// ─────────────────────────────────────────────────────────────────────────────
// Row shapes
// ─────────────────────────────────────────────────────────────────────────────

type EventRow = {
  id: number;
  event_type: string;
  severity: number;
  risk_score: number;
  service: string;
  location: string;
  actor_type: string;
  actor_id: string | null;
  target: string | null;
  result: string;
  detail: string | null;
  request_id: string | null;
  ip_hash: string | null;
  event_count: number;
  fingerprint: string;
  metadata: Record<string, unknown> | null;
  occurred_at: string;
};

type IncidentRow = {
  id: string;
  reference: string;
  fingerprint: string;
  status: string;
  severity: number;
  risk_score: number;
  category: string;
  title: string;
  summary: string | null;
  service: string;
  event_count: number;
  first_seen: string;
  last_seen: string;
  silenced_until: string | null;
  last_alert_at: string | null;
  alert_count: number;
  recovery_alert_at: string | null;
  detection_reason: string | null;
  runbook: string | null;
  parent_incident_id: string | null;
  acknowledged_by?: string | null;
  acknowledged_at?: string | null;
  metadata?: Record<string, unknown> | null;
};

function db(): SupabaseClient | null {
  const url = serverSupabaseUrl();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** A missing table means 0127 has not been applied — degrade, do not crash. */
function isMissingTable(code: string | undefined): boolean {
  return code === "42P01" || code === "PGRST205";
}

const ms = (iso: string | null): number => (iso ? Date.parse(iso) : 0);

export function toEventRecord(row: EventRow): SecurityEventRecord {
  return {
    id: row.id,
    type: row.event_type as SecurityEventType,
    severity: row.severity as Severity,
    riskScore: row.risk_score,
    service: row.service,
    where: row.location,
    actorType: row.actor_type as ActorType,
    actorId: row.actor_id,
    target: row.target,
    result: row.result as EventResult,
    detail: row.detail,
    requestId: row.request_id,
    ipHash: row.ip_hash,
    count: row.event_count,
    fingerprint: row.fingerprint,
    metadata: row.metadata ?? {},
    occurredAt: Date.parse(row.occurred_at),
  };
}

export function toSnapshot(row: IncidentRow, lastAlertSeverity: Severity | null): IncidentSnapshot {
  return {
    id: row.id,
    reference: row.reference,
    fingerprint: row.fingerprint,
    status: row.status as IncidentStatus,
    severity: row.severity as Severity,
    riskScore: row.risk_score,
    eventCount: row.event_count,
    firstSeen: ms(row.first_seen),
    lastSeen: ms(row.last_seen),
    lastAlertAt: row.last_alert_at ? ms(row.last_alert_at) : null,
    alertCount: row.alert_count,
    audibleAlertCount: audibleAlerts(row),
    lastAlertSeverity,
    silencedUntil: row.silenced_until ? ms(row.silenced_until) : null,
    recoveryAlertAt: row.recovery_alert_at ? ms(row.recovery_alert_at) : null,
    quiet: row.metadata?.quiet === true,
  };
}

/** Alerts that made a sound. A row from before this was recorded: all of them. */
function audibleAlerts(row: Pick<IncidentRow, "metadata" | "alert_count">): number {
  return Number(row.metadata?.audibleAlerts ?? row.alert_count) || 0;
}

/** The incident's type: stored since Phase 1, else its fingerprint prefix. */
export function incidentType(row: Pick<IncidentRow, "fingerprint" | "metadata" | "category">): string {
  const stored = row.metadata?.type;
  if (typeof stored === "string" && /^[a-z_]+$/.test(stored)) return stored;
  return row.fingerprint.split(":")[0] || row.category;
}

/** What a finding adds to an incident's metadata on every open/update. */
function findingMetadata(finding: Finding, existing?: Record<string, unknown> | null): Record<string, unknown> {
  const next: Record<string, unknown> = { ...(existing ?? {}), type: finding.type, quiet: Boolean(finding.quiet) };
  if (finding.profile) next.profile = finding.profile;
  return next;
}

/** Short content hash of a rendered message: "did anything visible change?". */
function renderHash(text: string): string {
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

/** Build the transport's view of an incident row. */
function notificationFor(
  row: IncidentRow,
  extra: { now: number; related?: RelatedIncident[]; escalatedFrom?: Severity | null; type?: string },
): IncidentNotification {
  return {
    id: row.id,
    reference: row.reference,
    severity: row.severity as Severity,
    type: extra.type ?? incidentType(row),
    title: row.title,
    category: row.category,
    service: row.service,
    riskScore: row.risk_score,
    status: row.status,
    eventCount: row.event_count,
    firstSeen: new Date(ms(row.first_seen)),
    lastSeen: new Date(ms(row.last_seen)),
    detectionReason: row.detection_reason ?? "",
    runbook: row.runbook,
    escalatedFrom: extra.escalatedFrom ?? null,
    profile: readProfile(row.metadata?.profile),
    related: extra.related,
    quiet: row.metadata?.quiet === true,
    now: new Date(extra.now),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Reads
// ─────────────────────────────────────────────────────────────────────────────

export async function loadRecentEvents(
  client: SupabaseClient,
  sinceMs: number,
): Promise<SecurityEventRecord[]> {
  // Paged: PostgREST caps a single response at 1,000 rows (see paginate.ts),
  // which silently hid most of a storm from the detectors.
  const { data, error } = await fetchAllPages<EventRow>(
    (from, to) =>
      client
        .from("security_events")
        .select(
          "id,event_type,severity,risk_score,service,location,actor_type,actor_id,target,result,detail,request_id,ip_hash,event_count,fingerprint,metadata,occurred_at",
        )
        .gte("occurred_at", new Date(sinceMs).toISOString())
        .order("occurred_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to) as unknown as PromiseLike<PageResult<EventRow>>,
    detectionMaxEvents(),
  );

  if (error) {
    if (isMissingTable(error.code)) return [];
    throw new Error(`security_events read failed: ${error.message}`);
  }
  return (data ?? []).map((row) => toEventRecord(row));
}

export async function loadLiveIncidents(client: SupabaseClient): Promise<IncidentRow[]> {
  const { data, error } = await client
    .from("security_incidents")
    .select("*")
    .in("status", LIVE_STATUSES as unknown as string[])
    .order("last_seen", { ascending: false });

  if (error) {
    if (isMissingTable(error.code)) return [];
    throw new Error(`security_incidents read failed: ${error.message}`);
  }
  return (data ?? []) as IncidentRow[];
}

export async function loadBaselines(client: SupabaseClient): Promise<Map<string, Baseline>> {
  const out = new Map<string, Baseline>();
  const { data, error } = await client
    .from("security_baselines")
    .select("signal,mean,stddev,sample_count,computed_at")
    .order("computed_at", { ascending: false })
    .limit(500);
  if (error || !data) return out;
  for (const row of data as { signal: string; mean: number; stddev: number | null; sample_count: number }[]) {
    // Newest first, so the first sighting of a signal wins.
    if (!out.has(row.signal)) {
      out.set(row.signal, {
        signal: row.signal,
        mean: Number(row.mean),
        stddev: row.stddev === null ? null : Number(row.stddev),
        sampleCount: row.sample_count,
      });
    }
  }
  return out;
}

/**
 * Severity at the time of an incident's last notification.
 *
 * Stored on the incident's `metadata` at send time rather than recomputed,
 * because "what did we last TELL them?" is not derivable from the incident's
 * current state: severity only moves upward, so comparing an escalation
 * against the current value would always say "no change".
 */
async function lastAlertSeverities(
  client: SupabaseClient,
  incidents: IncidentRow[],
): Promise<Map<string, Severity>> {
  const out = new Map<string, Severity>();
  const alerted = incidents.filter((i) => i.alert_count > 0);
  if (!alerted.length) return out;
  // The incident's own severity only moves upward within its life
  // (mergeFinding), so the severity at last alert is recoverable from the
  // alert count boundary: we store it in metadata at send time.
  for (const incident of alerted) {
    const stored = incident.metadata?.lastAlertSeverity;
    if (typeof stored === "number" && stored >= 1 && stored <= 4) {
      out.set(incident.id, stored as Severity);
    } else {
      // Pre-existing incident with no stored value: assume it was alerted at
      // its current severity, which makes "escalated?" false. Failing toward
      // silence here is right — the alternative re-alerts every pass.
      out.set(incident.id, incident.severity as Severity);
    }
  }
  return out;
}

/**
 * The Telegram message that first announced each incident (plan 1.6): the
 * earliest SENT alert/escalation carrying a message id. One query for every
 * incident in the pass. A missing column (migration 0188 pending) or table
 * yields an empty map: nothing is edited and nothing is replied to, and
 * alerting carries on as before.
 */
async function loadOriginalMessages(client: SupabaseClient, incidentIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!incidentIds.length) return out;
  const { data, error } = await client
    .from("alert_deliveries")
    .select("incident_id,telegram_message_id,kind,status,created_at")
    .in("incident_id", incidentIds)
    .order("created_at", { ascending: true })
    .limit(1000);
  if (error || !data) return out;
  for (const row of data as {
    incident_id: string;
    telegram_message_id: number | string | null;
    kind: string;
    status: string;
  }[]) {
    if (out.has(row.incident_id)) continue;
    if (row.status !== "sent" || (row.kind !== "alert" && row.kind !== "escalation")) continue;
    const id = Number(row.telegram_message_id);
    if (Number.isSafeInteger(id) && id > 0) out.set(row.incident_id, id);
  }
  return out;
}

/** Child incidents per parent, for the "Related:" lines on the parent's message. */
async function loadRelated(client: SupabaseClient, parentIds: string[]): Promise<Map<string, RelatedIncident[]>> {
  const out = new Map<string, RelatedIncident[]>();
  if (!parentIds.length) return out;
  const { data, error } = await client
    .from("security_incidents")
    .select("reference,title,event_count,parent_incident_id,first_seen")
    .in("parent_incident_id", parentIds)
    .order("first_seen", { ascending: true })
    .limit(200);
  if (error || !data) return out;
  for (const row of data as {
    reference: string;
    title: string;
    event_count: number;
    parent_incident_id: string;
  }[]) {
    const list = out.get(row.parent_incident_id) ?? [];
    list.push({ reference: row.reference, title: row.title, eventCount: row.event_count });
    out.set(row.parent_incident_id, list);
  }
  return out;
}

/**
 * The ROLE of whoever acknowledged an incident, for the recovery message.
 * Only the role leaves this function — never the profile id or a name.
 */
async function acknowledgerRole(client: SupabaseClient, profileId: string | null | undefined): Promise<string | null> {
  if (!profileId) return null;
  const { data, error } = await client.from("profiles").select("role").eq("id", profileId).maybeSingle();
  if (error || !data) return null;
  const role = (data as { role?: unknown }).role;
  return typeof role === "string" ? role : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Writes
// ─────────────────────────────────────────────────────────────────────────────

async function openIncident(
  client: SupabaseClient,
  finding: Finding,
  parentId: string | null,
): Promise<IncidentRow | null> {
  const { data: reference, error: refError } = await client.rpc("next_incident_reference");
  if (refError) {
    if (isMissingTable(refError.code)) return null;
    throw new Error(`next_incident_reference failed: ${refError.message}`);
  }

  const { data, error } = await client
    .from("security_incidents")
    .insert({
      reference,
      fingerprint: finding.fingerprint,
      status: "open",
      severity: finding.severity,
      risk_score: finding.riskScore,
      category: finding.category,
      title: finding.title,
      summary: finding.detectionReason,
      service: finding.service,
      parent_incident_id: parentId,
      event_count: finding.eventCount,
      first_seen: new Date(finding.firstSeen).toISOString(),
      last_seen: new Date(finding.lastSeen).toISOString(),
      detection_reason: finding.detectionReason,
      runbook: finding.runbook ?? null,
      metadata: findingMetadata(finding),
    })
    .select("*")
    .single();

  if (error) {
    // 23505 = another pass opened this incident between our read and write.
    // That is the dedupe index doing its job, not an error.
    if (error.code === "23505") {
      const { data: existing } = await client
        .from("security_incidents")
        .select("*")
        .eq("fingerprint", finding.fingerprint)
        .in("status", LIVE_STATUSES as unknown as string[])
        .maybeSingle();
      return (existing as IncidentRow) ?? null;
    }
    if (isMissingTable(error.code)) return null;
    throw new Error(`incident insert failed: ${error.message}`);
  }
  return data as IncidentRow;
}

/** Attach the evidence rows to the incident so the detail page can show them. */
async function attachEvidence(
  client: SupabaseClient,
  incidentId: string,
  eventIds: number[],
): Promise<void> {
  if (!eventIds.length) return;
  const { error } = await client
    .from("security_events")
    .update({ incident_id: incidentId })
    .in("id", eventIds)
    .is("incident_id", null);
  if (error && !isMissingTable(error.code)) {
    console.error("[security-incidents] evidence attach failed:", error.message);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// The pass
// ─────────────────────────────────────────────────────────────────────────────

export interface ScanSummary {
  ranAt: string;
  eventsScanned: number;
  findings: number;
  incidentsOpened: number;
  incidentsUpdated: number;
  incidentsRecovered: number;
  notificationsSent: number;
  notificationsSuppressed: number;
  notificationsFailed: number;
  /** Original messages edited in place this pass (not counted as alerts). */
  messagesEdited: number;
  /** Human-readable, for the cron response and the admin console. */
  notes: string[];
}

/**
 * One detection + incident + notification pass.
 *
 * Order is deliberate:
 *   1. flush buffered events, so this pass sees what just happened;
 *   2. detect over the lookback window;
 *   3. correlate, so a narrative has a parent before children are notified;
 *   4. open/update incidents;
 *   5. notify, applying suppression against the LIVE set including anything
 *      opened in step 4;
 *   6. recover incidents that have gone quiet;
 *   7. check the alerting pipeline's own health.
 */
export async function runSecurityScan(now = Date.now()): Promise<ScanSummary> {
  const summary: ScanSummary = {
    ranAt: new Date(now).toISOString(),
    eventsScanned: 0,
    findings: 0,
    incidentsOpened: 0,
    incidentsUpdated: 0,
    incidentsRecovered: 0,
    notificationsSent: 0,
    notificationsSuppressed: 0,
    notificationsFailed: 0,
    messagesEdited: 0,
    notes: [],
  };

  const client = db();
  if (!client) {
    summary.notes.push("Supabase is not configured; scan skipped.");
    return summary;
  }

  // 1. Anything still sitting in the sink's buffer belongs in this pass.
  await flushSecurityEvents().catch(() => {});

  const sinceMs = now - detectionLookbackMinutes() * 60_000;
  const [events, liveIncidents, baselines] = await Promise.all([
    loadRecentEvents(client, sinceMs),
    loadLiveIncidents(client),
    loadBaselines(client),
  ]);
  summary.eventsScanned = events.length;

  if (!events.length && !liveIncidents.length) {
    summary.notes.push("No security events in the window and no live incidents.");
    return summary;
  }

  // 2 + 3. The live incidents' first_seen lets a detector see how long an
  // attack has run beyond the one-hour window (the storm duration rule).
  const incidentFirstSeen = new Map(liveIncidents.map((i) => [i.fingerprint, ms(i.first_seen)]));
  const findings = detect({ now, events, baselines, incidentFirstSeen });
  summary.findings = findings.length;
  const parents = correlate(findings);

  const byFingerprint = new Map(liveIncidents.map((i) => [i.fingerprint, i]));
  const alertSeverities = await lastAlertSeverities(client, liveIncidents);
  const touched: { incident: IncidentRow; finding: Finding; escalatedFrom: Severity | null }[] = [];

  // 4. Open or update.
  for (const finding of findings) {
    const existing = byFingerprint.get(finding.fingerprint);

    if (!existing) {
      const parentFingerprint = parents.get(finding.fingerprint);
      const parentId = parentFingerprint
        ? (byFingerprint.get(parentFingerprint)?.id ?? null)
        : null;
      const opened = await openIncident(client, finding, parentId);
      if (!opened) {
        summary.notes.push("Incident tables are absent (migration 0127 pending); nothing recorded.");
        return summary;
      }
      summary.incidentsOpened++;
      byFingerprint.set(finding.fingerprint, opened);
      await attachEvidence(client, opened.id, finding.eventIds);
      touched.push({ incident: opened, finding, escalatedFrom: null });
      continue;
    }

    const update = mergeFinding(
      {
        severity: existing.severity as Severity,
        riskScore: existing.risk_score,
        eventCount: existing.event_count,
        firstSeen: ms(existing.first_seen),
        lastSeen: ms(existing.last_seen),
        status: existing.status as IncidentStatus,
      },
      finding,
    );

    const { data: updated, error } = await client
      .from("security_incidents")
      .update({
        severity: update.severity,
        risk_score: update.riskScore,
        event_count: update.eventCount,
        status: update.status,
        first_seen: new Date(update.firstSeen).toISOString(),
        last_seen: new Date(update.lastSeen).toISOString(),
        detection_reason: finding.detectionReason,
        // A finding that is no longer quiet (escalated past the storm rules)
        // clears the flag; severity itself never falls (mergeFinding).
        metadata: findingMetadata({ ...finding, quiet: finding.quiet && update.severity === finding.severity }, existing.metadata),
      })
      .eq("id", existing.id)
      .select("*")
      .single();

    if (error) {
      console.error("[security-incidents] update failed:", error.message);
      continue;
    }
    summary.incidentsUpdated++;
    const row = updated as IncidentRow;
    byFingerprint.set(finding.fingerprint, row);
    await attachEvidence(client, row.id, finding.eventIds);
    touched.push({
      incident: row,
      finding,
      escalatedFrom: update.escalated ? (existing.severity as Severity) : null,
    });
  }

  // 5. Notify. The live set now includes incidents opened above, so a child
  // opened in the same pass as its parent is still suppressed.
  const liveRows = () => [...byFingerprint.values()].filter((i) => isLive(i.status as IncidentStatus));
  const liveFingerprints = new Set(liveRows().map((i) => i.fingerprint));
  const byId = new Map([...byFingerprint.values()].map((i) => [i.id, i]));
  const byReference = new Map([...byFingerprint.values()].map((i) => [i.reference, i]));
  const originals = await loadOriginalMessages(client, [...byId.keys()]);
  /** Incidents whose ORIGINAL message was sent in this pass — already current. */
  const sentThisPass = new Set<string>();

  for (const { incident, finding, escalatedFrom } of touched) {
    const snapshot = toSnapshot(incident, alertSeverities.get(incident.id) ?? null);
    const parentRow = incident.parent_incident_id ? byId.get(incident.parent_incident_id) : null;

    // A spike whose type a live durable incident on the same service already
    // counts adds nothing (plan 1.1). Linked as that incident's child so its
    // message can say "Related: …".
    const spikeParentRef = spikeSuppressor(
      { fingerprint: incident.fingerprint, service: incident.service },
      liveRows().map((i) => ({
        reference: i.reference,
        fingerprint: i.fingerprint,
        service: i.service,
        type: incidentType(i),
      })),
    );
    if (spikeParentRef && !incident.parent_incident_id) {
      const spikeParent = byReference.get(spikeParentRef);
      if (spikeParent) {
        await client.from("security_incidents").update({ parent_incident_id: spikeParent.id }).eq("id", incident.id);
        incident.parent_incident_id = spikeParent.id;
      }
    }

    const decision = decideAlert(snapshot, {
      now,
      suppressedBy:
        suppressorFor(incident.fingerprint, liveFingerprints) ??
        spikeParentRef ??
        parentSuppressor(
          { parentIncidentId: incident.parent_incident_id, service: incident.service },
          parentRow
            ? {
                id: parentRow.id,
                reference: parentRow.reference,
                service: parentRow.service,
                live: isLive(parentRow.status as IncidentStatus),
              }
            : null,
        ),
    });

    if (!decision.notify) {
      summary.notificationsSuppressed++;
      summary.notes.push(`${incident.reference}: ${decision.reason}`);
      continue;
    }

    // Escalation replies to the original alert, so the chat reads as one
    // thread per incident (plan 1.6). A first alert starts the thread.
    const replyTo = decision.kind === "escalation" ? (originals.get(incident.id) ?? null) : null;
    // An escalation held by the cooldown is sent on a LATER pass, when the
    // merge no longer reports a change; "from" is what we last told the chat.
    const from = decision.kind === "escalation" ? (escalatedFrom ?? snapshot.lastAlertSeverity) : escalatedFrom;
    const result = await notifyIncident(
      notificationFor(
        { ...incident, detection_reason: incident.detection_reason ?? finding.detectionReason },
        { now, escalatedFrom: from, type: finding.type },
      ),
      { replyTo, silent: decision.silent, kind: decision.kind === "escalation" ? "escalation" : "alert" },
    );

    if (result.status === "sent") summary.notificationsSent++;
    else summary.notificationsFailed++;

    const isOriginal = !originals.has(incident.id) && result.status === "sent" && Boolean(result.messageId);
    if (isOriginal) {
      originals.set(incident.id, result.messageId as number);
      sentThisPass.add(incident.id);
    }

    // Recorded even on failure: an incident we TRIED to announce must not be
    // re-announced on the next pass every five minutes. The delivery failure
    // is itself tracked, and the pipeline-degraded check below is what makes
    // a broken channel visible.
    //
    // The error is CHECKED, not swallowed. When this write silently failed
    // (the metadata column did not exist yet), alert_count stayed at 0 — which
    // means every subsequent pass would have read "never notified" and sent
    // the alert again, every five minutes. A dedupe system whose bookkeeping
    // write can fail quietly has no dedupe.
    const previousAudible = audibleAlerts(incident);
    const metadata: Record<string, unknown> = {
      ...(incident.metadata ?? {}),
      lastAlertSeverity: incident.severity,
      audibleAlerts: previousAudible + (decision.silent ? 0 : 1),
    };
    // The original message's text is what the next pass compares against
    // before editing; an escalation reply is a different message.
    if (isOriginal) metadata.telegramRender = renderHash(result.text);
    const { error: bookkeepingError } = await client
      .from("security_incidents")
      .update({
        alert_count: incident.alert_count + 1,
        last_alert_at: new Date(now).toISOString(),
        metadata,
      })
      .eq("id", incident.id);
    incident.metadata = metadata;
    incident.alert_count += 1;
    if (bookkeepingError) {
      console.error(
        `[security-incidents] CRITICAL: could not record the notification for ${incident.reference} — it may be re-sent on the next pass: ${bookkeepingError.message}`,
      );
      summary.notes.push(
        `${incident.reference}: notification recorded FAILED (${bookkeepingError.message}) — duplicate alerts are possible until this is fixed`,
      );
    }
  }

  // 6. Recovery and edits — for every live incident, including ones with no
  // finding this pass (which is exactly how recovery is detected).
  //
  // Before deciding, advance `last_seen` from the RAW events in the window,
  // not just from findings. A detector stops producing findings as soon as an
  // attack drops below its threshold, but the attack has not stopped — and
  // the recovery message says "no further events", so that had better be what
  // was measured. Without this, a burst-then-trickle attack was announced as
  // recovered while attempts were still arriving.
  //
  // This works because the detection lookback (60 min) is longer than the
  // recovery quiet period (30 min); if an operator inverts those, recovery
  // falls back to finding-driven timestamps, which is the older, weaker
  // behaviour rather than a wrong one.
  const latestEventPerFingerprint = new Map<string, number>();
  for (const e of events) {
    const seen = latestEventPerFingerprint.get(e.fingerprint) ?? 0;
    if (e.occurredAt > seen) latestEventPerFingerprint.set(e.fingerprint, e.occurredAt);
  }

  const live = await loadLiveIncidents(client);
  const related = await loadRelated(client, live.map((i) => i.id));

  for (const incident of live) {
    const latest = latestEventPerFingerprint.get(incident.fingerprint) ?? 0;
    if (latest > ms(incident.last_seen)) {
      const lastSeen = new Date(latest).toISOString();
      await client.from("security_incidents").update({ last_seen: lastSeen }).eq("id", incident.id);
      incident.last_seen = lastSeen;
    }

    const snapshot = toSnapshot(incident, alertSeverities.get(incident.id) ?? null);
    const decision = decideRecovery(snapshot, { now });
    const original = originals.get(incident.id) ?? null;

    if (decision.recovered) {
      await client
        .from("security_incidents")
        .update({
          status: "recovered",
          recovered_at: new Date(now).toISOString(),
          resolution: decision.reason,
          ...(decision.notify ? { recovery_alert_at: new Date(now).toISOString() } : {}),
        })
        .eq("id", incident.id);
      summary.incidentsRecovered++;
      incident.status = "recovered";

      if (decision.notify) {
        // Exactly one recovery per incident (decideRecovery + recovery_alert_at),
        // sent as a reply to the original alert. Silent when nobody was ever
        // paged audibly for it: a recovery should not buzz louder than the alarm.
        const audible = audibleAlerts(incident);
        const role = await acknowledgerRole(client, incident.acknowledged_by);
        const result = await notifyRecovery(
          {
            id: incident.id,
            reference: incident.reference,
            severity: incident.severity as Severity,
            type: incidentType(incident),
            title: incident.title,
            eventCount: incident.event_count,
            firstSeen: new Date(ms(incident.first_seen)),
            recoveredAt: new Date(now),
            profile: readProfile(incident.metadata?.profile),
            acknowledged: incident.acknowledged_at
              ? { role, at: new Date(ms(incident.acknowledged_at)) }
              : null,
            block: await activeBlockUntil(client, incident.id, new Date(now)),
          },
          { replyTo: original, silent: audible === 0 },
        );
        if (result.status === "sent") summary.notificationsSent++;
        else summary.notificationsFailed++;
      }
    }

    // Edit the original message in place: at most once per pass, only when
    // what it would show has changed. Edits are not alerts — they are not
    // recorded as deliveries and never touch alert_count (plan 1.6).
    if (original && !sentThisPass.has(incident.id) && incident.metadata?.telegramEdit !== "disabled") {
      await editOriginal(client, incident, original, {
        now,
        related: related.get(incident.id) ?? [],
        summary,
      });
    }
  }

  // 7. Is the alerting pipeline itself healthy? (§41)
  await checkAlertPipeline(client, now, summary);

  return summary;
}

/**
 * Bring an incident's original Telegram message up to date. Never throws;
 * the rendered text's hash is stored so an unchanged incident costs no call.
 */
async function editOriginal(
  client: SupabaseClient,
  incident: IncidentRow,
  messageId: number,
  ctx: { now: number; related: RelatedIncident[]; summary: ScanSummary },
): Promise<void> {
  const notification = notificationFor(incident, { now: ctx.now, related: ctx.related });
  const hash = renderHash(renderIncident(notification));
  if (incident.metadata?.telegramRender === hash) return; // nothing visible changed
  const { status } = await editIncident(messageId, notification);
  if (status === "skipped" || status === "failed") return;
  if (status === "edited") ctx.summary.messagesEdited++;
  const metadata: Record<string, unknown> = { ...(incident.metadata ?? {}), telegramRender: hash };
  // Someone deleted the message in the chat: stop editing it. Replies still
  // go out (allow_sending_without_reply), as plain messages.
  if (status === "gone") metadata.telegramEdit = "disabled";
  incident.metadata = metadata;
  await client.from("security_incidents").update({ metadata }).eq("id", incident.id);
}

/**
 * Detect the case the brief calls out explicitly: events are being recorded
 * and incidents are opening, but nothing is reaching anyone.
 *
 * Reads `alert_deliveries` rather than security events, so a failure of the
 * notification path cannot hide itself behind the notification path.
 */
async function checkAlertPipeline(
  client: SupabaseClient,
  now: number,
  summary: ScanSummary,
): Promise<void> {
  const since = new Date(now - 3600_000).toISOString();
  const { data, error } = await client
    .from("alert_deliveries")
    .select("status")
    .gte("created_at", since)
    .limit(500);
  if (error || !data) return;

  const failures = data.filter((d) => (d as { status: string }).status === "failed").length;
  const sent = data.filter((d) => (d as { status: string }).status === "sent").length;
  if (failures < alertPipelineFailureThreshold() || sent > 0) return;

  summary.notes.push(
    `Alert pipeline degraded: ${failures} delivery failures and no successes in the last hour.`,
  );
  logSecurityEvent({
    type: "alert_pipeline_degraded",
    where: "lib/security/incidents",
    detail: `${failures} alert deliveries failed in the last hour with no successes`,
    count: failures,
    metadata: { failures, window: "1h" },
  });
  // Sent through the channel that is failing, on the chance it has recovered.
  // If it has not, the attempt is recorded like any other.
  await notifyPipelineDegraded({
    eventsAffected: summary.incidentsOpened + summary.incidentsUpdated,
    deliveryFailures: failures,
    fallback: "GitHub Actions failure email; /admin/security",
  });
}
