import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { changedRow } from "@/lib/db/changed-row";
import { blockExpiry, type BlockDuration } from "@/lib/security/block-policy";
import { endOfHashDay, startOfHashDay } from "@/lib/security/client-hash";
import { clientHandle, normalizeCountry, readUaFamily, type UaFamily } from "@/lib/security/model";
import { fetchAllPages, type PageResult } from "@/lib/security/paginate";

/**
 * Temporary client blocks (plan 2.4, migration 0189): who can be blocked, who
 * is blocked, and the two writes. Enforcement is in `lib/rate-limit.ts`;
 * authorization and audit are in the server actions that call this.
 *
 * A block is always placed from EVIDENCE. The browser names an event of the
 * incident, never a hash or an address, and the client is read from that event
 * here. So the console cannot be used to block an arbitrary visitor, and the
 * full hash never leaves the server.
 */

export interface BlockCandidate {
  /** The newest event of this client: what the browser sends back. */
  eventId: number;
  /** `#a3f9` */
  handle: string;
  events: number;
  uaFamily: UaFamily | null;
  country: string | null;
  /** Why it cannot be blocked now, or null when it can. */
  unavailable: string | null;
}

export interface ActiveBlock {
  id: string;
  handle: string;
  reason: string;
  createdAt: string;
  expiresAt: string;
  createdBy: string;
  incidentReference: string | null;
}

const MAX_CANDIDATES = 5;
/** Enough to rank the clients of any storm; evidence beyond it is the same clients. */
const MAX_EVENTS = 5_000;

const OWN_NETWORK = "This is the connection you are using now. Blocking it would also block everyone who shares it.";
const CRAWLER = "Verified search crawlers are never blocked.";
const ALREADY = "Already blocked.";

type EventRow = {
  id: number;
  ip_hash: string | null;
  event_count: number | null;
  occurred_at: string;
  metadata: Record<string, unknown> | null;
};

const isMissing = (code: string | undefined) => code === "42P01" || code === "PGRST205";

async function blockedHashes(db: SupabaseClient, hashes: string[], now: Date): Promise<Set<string>> {
  if (!hashes.length) return new Set();
  const { data, error } = await db
    .from("security_blocks")
    .select("ip_hash,expires_at")
    .in("ip_hash", hashes)
    .is("revoked_at", null)
    .gte("expires_at", now.toISOString());
  if (error && !isMissing(error.code)) throw new Error(`block lookup failed: ${error.message}`);
  return new Set(((data ?? []) as { ip_hash: string }[]).map((r) => r.ip_hash));
}

function unavailableReason(
  row: EventRow,
  ownHash: string | null,
  blocked: ReadonlySet<string>,
): string | null {
  if (row.ip_hash && blocked.has(row.ip_hash)) return ALREADY;
  if (readUaFamily(row.metadata?.uaFamily) === "verified crawler") return CRAWLER;
  if (ownHash && row.ip_hash === ownHash) return OWN_NETWORK;
  return null;
}

/**
 * The busiest clients in an incident's evidence, from the current hash day
 * only: an older hash matches nobody today, so blocking it would do nothing.
 */
export async function blockCandidates(
  db: SupabaseClient,
  incidentId: string,
  ownHash: string | null,
  now: Date = new Date(),
): Promise<BlockCandidate[]> {
  const { data, error } = await fetchAllPages<EventRow>(
    (from, to) =>
      db
        .from("security_events")
        .select("id,ip_hash,event_count,occurred_at,metadata")
        .eq("incident_id", incidentId)
        .gte("occurred_at", startOfHashDay(now).toISOString())
        .order("occurred_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to) as unknown as PromiseLike<PageResult<EventRow>>,
    MAX_EVENTS,
  );
  if (error) throw new Error(`block candidates failed: ${error.message}`);

  const clients = new Map<string, { newest: EventRow; events: number }>();
  for (const row of data ?? []) {
    if (!row.ip_hash) continue;
    const entry = clients.get(row.ip_hash) ?? { newest: row, events: 0 };
    entry.events += Math.max(1, row.event_count ?? 1);
    clients.set(row.ip_hash, entry);
  }
  const top = [...clients.values()]
    .sort((a, b) => b.events - a.events || b.newest.id - a.newest.id)
    .slice(0, MAX_CANDIDATES);
  const blocked = await blockedHashes(db, top.map((c) => c.newest.ip_hash!), now);

  return top.map(({ newest, events }) => ({
    eventId: newest.id,
    handle: clientHandle(newest.ip_hash) ?? "#????",
    events,
    uaFamily: newest.metadata?.uaFamily === undefined ? null : readUaFamily(newest.metadata.uaFamily),
    country: normalizeCountry(typeof newest.metadata?.country === "string" ? newest.metadata.country : null),
    unavailable: unavailableReason(newest, ownHash, blocked),
  }));
}

export type AddBlockResult =
  | { ok: true; id: string; handle: string; expiresAt: string }
  | { ok: false; error: string };

/** Place a block on the client behind one event of this incident. */
export async function addBlock(
  db: SupabaseClient,
  input: {
    incident: { id: string; reference: string };
    eventId: number;
    duration: BlockDuration;
    adminId: string;
    ownHash: string | null;
    now?: Date;
  },
): Promise<AddBlockResult> {
  const now = input.now ?? new Date();
  const { data, error } = await db
    .from("security_events")
    .select("id,ip_hash,event_count,occurred_at,metadata")
    .eq("id", input.eventId)
    .eq("incident_id", input.incident.id)
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  const event = data as EventRow | null;
  if (!event?.ip_hash) return { ok: false, error: "That client is not part of this incident." };
  if (Date.parse(event.occurred_at) < startOfHashDay(now).getTime()) {
    return {
      ok: false,
      error: "That client was last seen before 07:00 today, when client handles change. It can no longer be recognised, so there is nothing to block.",
    };
  }
  const refused = unavailableReason(event, input.ownHash, await blockedHashes(db, [event.ip_hash], now));
  if (refused) return { ok: false, error: refused };

  const expiresAt = blockExpiry(input.duration, now, endOfHashDay(now)).toISOString();
  const { data: row, error: insertError } = await db
    .from("security_blocks")
    .insert({
      ip_hash: event.ip_hash,
      reason: `Blocked from incident ${input.incident.reference}`,
      incident_id: input.incident.id,
      created_by: input.adminId,
      created_at: now.toISOString(),
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (insertError) {
    return {
      ok: false,
      error: isMissing(insertError.code)
        ? "Blocking is not available yet: migration 0189 has not been applied to this database."
        : insertError.message,
    };
  }
  return { ok: true, id: (row as { id: string }).id, handle: clientHandle(event.ip_hash) ?? "#????", expiresAt };
}

export type RemoveBlockResult =
  | { ok: true; handle: string; incidentId: string | null }
  | { ok: false; error: string };

/** End a block now. The row stays, with who ended it and when. */
export async function removeBlock(
  db: SupabaseClient,
  input: { blockId: string; adminId: string; now?: Date },
): Promise<RemoveBlockResult> {
  const now = (input.now ?? new Date()).toISOString();
  const changed = changedRow<{ ip_hash: string; incident_id: string | null }>(
    await db
      .from("security_blocks")
      .update({ revoked_at: now, revoked_by: input.adminId })
      .eq("id", input.blockId)
      .is("revoked_at", null)
      .gte("expires_at", now)
      .select("ip_hash,incident_id"),
  );
  if (!changed.ok) {
    return {
      ok: false,
      error: changed.reason === "error" ? changed.message : "That block has already ended or been removed.",
    };
  }
  return { ok: true, handle: clientHandle(changed.row.ip_hash) ?? "#????", incidentId: changed.row.incident_id };
}

/** Blocks in force now, ending soonest first. Null when the read failed. */
export async function listActiveBlocks(db: SupabaseClient, now: Date = new Date()): Promise<ActiveBlock[] | null> {
  const { data, error } = await db
    .from("security_blocks")
    .select("id,ip_hash,reason,incident_id,created_by,created_at,expires_at")
    .is("revoked_at", null)
    .gte("expires_at", now.toISOString())
    .order("expires_at", { ascending: true })
    .limit(200);
  if (error) {
    if (!isMissing(error.code)) console.error("[security-blocks] list failed:", error.message);
    return null;
  }
  const rows = (data ?? []) as {
    id: string;
    ip_hash: string;
    reason: string;
    incident_id: string | null;
    created_by: string;
    created_at: string;
    expires_at: string;
  }[];
  const ids = [...new Set(rows.map((r) => r.incident_id).filter((id): id is string => Boolean(id)))];
  const references = new Map<string, string>();
  if (ids.length) {
    const { data: incidents } = await db.from("security_incidents").select("id,reference").in("id", ids);
    for (const i of (incidents ?? []) as { id: string; reference: string }[]) references.set(i.id, i.reference);
  }
  return rows.map((r) => ({
    id: r.id,
    handle: clientHandle(r.ip_hash) ?? "#????",
    reason: r.reason,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    createdBy: r.created_by,
    incidentReference: r.incident_id ? (references.get(r.incident_id) ?? null) : null,
  }));
}

/**
 * When the last block placed from this incident ends, for its recovery
 * message: "no further events" means something else while the client that
 * caused them is being refused. Null when there is none, or on a failed read.
 */
export async function activeBlockUntil(
  db: SupabaseClient,
  incidentId: string,
  now: Date,
): Promise<{ clients: number; until: Date } | null> {
  const { data, error } = await db
    .from("security_blocks")
    .select("ip_hash,expires_at")
    .eq("incident_id", incidentId)
    .is("revoked_at", null)
    .gte("expires_at", now.toISOString());
  const rows = error ? [] : ((data ?? []) as { ip_hash: string; expires_at: string }[]);
  if (!rows.length) return null;
  return {
    clients: new Set(rows.map((r) => r.ip_hash)).size,
    until: new Date(Math.max(...rows.map((r) => Date.parse(r.expires_at)))),
  };
}
