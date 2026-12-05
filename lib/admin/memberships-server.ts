import "server-only";
/**
 * Reads and the one write behind /admin/memberships (Institutional Book
 * Access, Phase 3; docs/INSTITUTIONAL-ACCESS.md). Server-only:
 * `institutional_memberships` is service-role only (0179), and every caller has
 * already passed its route or action guard and hands its client in.
 *
 * Lives under lib/admin, not lib/institutional, on purpose: it reads
 * `profiles` for the NAMES a librarian decides by. A name is display, never
 * identity — the identity a decision rests on is the row's `google_sub` and
 * institutional address, written from GoTrue in Phase 2 and never by anyone
 * here (identity-boundary.test.ts keeps lib/institutional off `profiles`).
 */
import type { createServiceClient } from "@/lib/supabase/server";
import { changedRow } from "@/lib/db/changed-row";
import { chunked, pagedScan } from "@/lib/db/paged-scan";
import type { QueueMembership } from "@/lib/institutional/queue";
import type { DecisionRow } from "@/lib/institutional/decision";

type Db = ReturnType<typeof createServiceClient>;

export const MEMBERSHIPS_TABLE = "institutional_memberships";

/** Far above PTEC's size (one row per student or staff member); a scan that reaches it is reported, never shown as whole. */
export const MEMBERSHIP_SCAN_CAP = 20_000;

/** Every column the queue shows. `google_sub` is not one of them: it is a key, not something a person reads. */
const QUEUE_COLUMNS =
  "user_id, status, source, requested_type, membership_type, valid_from, valid_until, identity_verified_at, institutional_email, decided_by, decided_at, internal_note, version, created_at, updated_at";

const DECISION_COLUMNS = "user_id, status, requested_type, membership_type, valid_until, version";

type DbQueueRow = {
  user_id: string;
  status: string;
  source: string;
  requested_type: string | null;
  membership_type: string | null;
  valid_from: string | null;
  valid_until: string | null;
  identity_verified_at: string;
  institutional_email: string;
  decided_by: string | null;
  decided_at: string | null;
  internal_note: string | null;
  version: number;
  created_at: string;
  updated_at: string;
};

/** PostgREST's "relation does not exist" — the window before 0179 is applied. */
const isMissingTable = (code: string | undefined) => code === "42P01" || code === "PGRST205";

export type QueueRead =
  | { ok: true; rows: QueueMembership[] }
  | { ok: false; missingTable: boolean };

/** Display names for the people a page mentions. Unknown ids are simply absent. */
async function profileNames(supabase: Db, ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const wanted = [...new Set(ids.filter((v): v is string => !!v))];
  const out = new Map<string, string>();
  for (const part of chunked(wanted)) {
    const { data } = await supabase.from("profiles").select("id, full_name").in("id", part);
    for (const p of (data ?? []) as { id: string; full_name: string | null }[]) {
      const name = p.full_name?.trim();
      if (name) out.set(p.id, name);
    }
  }
  return out;
}

/**
 * Every membership row, with display names. A failed or cut-short read is
 * reported — the page must never present a partial queue as the whole one, or
 * an outage as "no requests".
 */
export async function loadMembershipQueue(supabase: Db): Promise<QueueRead> {
  const scan = await pagedScan<DbQueueRow>(
    (from, to) => supabase.from(MEMBERSHIPS_TABLE).select(QUEUE_COLUMNS).order("user_id", { ascending: true }).range(from, to),
    MEMBERSHIP_SCAN_CAP,
  );
  if (scan.error) return { ok: false, missingTable: isMissingTable(scan.error.code) };
  if (scan.truncated) return { ok: false, missingTable: false };

  const names = await profileNames(supabase, scan.data.flatMap((r) => [r.user_id, r.decided_by]));
  return {
    ok: true,
    rows: scan.data.map((r) => ({
      userId: r.user_id,
      name: names.get(r.user_id) ?? null,
      institutionalEmail: r.institutional_email,
      status: r.status,
      source: r.source,
      requestedType: r.requested_type,
      membershipType: r.membership_type,
      validFrom: r.valid_from,
      validUntil: r.valid_until,
      identityVerifiedAt: r.identity_verified_at,
      decidedBy: r.decided_by,
      decidedByName: r.decided_by ? (names.get(r.decided_by) ?? null) : null,
      decidedAt: r.decided_at,
      internalNote: r.internal_note,
      version: r.version,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  };
}

export type DecisionRowRead = { ok: true; row: DecisionRow | null } | { ok: false };

/** The one row a decision is planned from, read fresh at the press. */
export async function loadDecisionRow(supabase: Db, userId: string): Promise<DecisionRowRead> {
  const { data, error } = await supabase.from(MEMBERSHIPS_TABLE).select(DECISION_COLUMNS).eq("user_id", userId).maybeSingle();
  if (error) return { ok: false };
  return { ok: true, row: (data as DecisionRow | null) ?? null };
}

export type DecisionWrite = { ok: true; version: number } | { ok: false; reason: "stale" | "failed" };

/**
 * Compare-and-set on the version the decision was planned from: a second
 * librarian pressing at the same moment changes nothing and is told the row
 * moved. The patch is the planner's, and never carries an identity column.
 */
export async function writeDecision(
  supabase: Db,
  userId: string,
  expectedVersion: number,
  patch: Record<string, string | null>,
): Promise<DecisionWrite> {
  const written = changedRow<{ version: number }>(
    await supabase
      .from(MEMBERSHIPS_TABLE)
      .update({ ...patch, version: expectedVersion + 1 })
      .eq("user_id", userId)
      .eq("version", expectedVersion)
      .select("version"),
  );
  if (!written.ok) return { ok: false, reason: written.reason === "no_match" ? "stale" : "failed" };
  return { ok: true, version: written.row.version };
}
