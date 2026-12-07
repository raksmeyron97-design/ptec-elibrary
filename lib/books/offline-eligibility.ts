// lib/books/offline-eligibility.ts
//
// May a copy of this book stay on a reader's device? (Institutional Book
// Access, Phase 6.) Pure, so the route that answers the question and the
// client that acts on the answer share one vocabulary, and both are testable
// offline.
//
// WHY THIS EXISTS. A saved copy outlives the decision that allowed it. The
// service worker answers `/api/books/<id>/file` cache-first, so once a book is
// on the device the server is not asked again — and a book saved while it was
// public stayed readable from /offline-reader after a librarian made it
// members-only, read-online-only, or catalogue-only, or withdrew it. The save
// was checked; the keeping never was.
//
// The rule is `canSaveOffline` from resolveBookAccess(), for a NEUTRAL viewer.
// Neutral is exact here, not an approximation: no viewer may keep a
// members-only book offline (Q3), so the answer never depends on who asks —
// which is also what lets the route answer without a session and without
// reading a membership.
//
// What this is not: DRM. Removing a copy stops THIS APP serving it; bytes a
// device already holds can be copied out of Cache Storage by anyone who looks.
// The decision only ever narrows — an id the server did not answer for is
// never removed.

import { resolveBookAccess, type BookAccess } from "@/lib/books/audience";

/** One request covers a whole device: lib/offline.ts caps a device at 20. */
export const OFFLINE_STATUS_MAX_IDS = 20;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Is this a book id the route can be asked about? */
export function isBookId(value: string): boolean {
  return UUID_RE.test(value);
}

/**
 * Why a copy may stay, or must go. Each removal reason is a fact about the
 * BOOK — none is about the viewer.
 */
export type OfflineKeepReason =
  | "allowed"
  | "members-only"
  | "catalogue-only"
  | "read-online-only"
  | "no-file"
  | "not-found";

export type OfflineVerdict = {
  id: string;
  keep: boolean;
  reason: OfflineKeepReason;
};

/** The policy columns of one published book, as the route reads them. */
export type OfflineEligibilityRow = {
  id: string;
  file_access?: string | null;
  allow_download?: boolean | null;
  audience_scope?: string | null;
  fileUrl: string | null;
};

/**
 * Parse `?ids=a,b,c`: book ids (uuids), de-duplicated, order kept.
 *
 * Returns null for a request that is not a question this route answers —
 * nothing, too many, or anything that is not a uuid. Refusing a malformed id
 * outright, rather than dropping it, keeps a bad client visible instead of
 * quietly checking fewer books than it thinks.
 */
export function parseOfflineStatusIds(raw: string | null): string[] | null {
  if (!raw) return null;
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  const ids: string[] = [];
  for (const part of parts) {
    if (!isBookId(part)) return null;
    const id = part.toLowerCase();
    if (!ids.includes(id)) ids.push(id);
  }
  return ids.length <= OFFLINE_STATUS_MAX_IDS ? ids : null;
}

function reasonFrom(access: BookAccess): OfflineKeepReason {
  if (access.canSaveOffline) return "allowed";
  if (access.membersOnly) return "members-only";
  if (access.reason === "no-file") return "no-file";
  if (access.reason === "catalogue-only") return "catalogue-only";
  return "read-online-only";
}

/**
 * The verdict for every id that was asked about.
 *
 * `rows` must be the result of a query that SUCCEEDED, restricted to
 * published books: an id absent from it is a book the library no longer
 * publishes, and its copy goes. A failed query is not an empty result — the
 * caller must not reach this function with one.
 */
export function offlineVerdicts(
  ids: readonly string[],
  rows: readonly OfflineEligibilityRow[],
): OfflineVerdict[] {
  const byId = new Map(rows.map((r) => [r.id.toLowerCase(), r]));
  return ids.map((id) => {
    const row = byId.get(id.toLowerCase());
    if (!row) return { id, keep: false, reason: "not-found" };
    const access = resolveBookAccess({
      file_access: row.file_access ?? null,
      allow_download: row.allow_download ?? undefined,
      audience_scope: row.audience_scope ?? null,
      fileUrl: row.fileUrl,
    });
    const reason = reasonFrom(access);
    return { id, keep: reason === "allowed", reason };
  });
}

/**
 * Read a response body defensively: the client acts on this by DELETING
 * things, so anything it does not recognise is no answer at all.
 */
export function readOfflineVerdicts(body: unknown): OfflineVerdict[] | null {
  if (!body || typeof body !== "object") return null;
  const list = (body as { books?: unknown }).books;
  if (!Array.isArray(list)) return null;
  const out: OfflineVerdict[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") return null;
    const { id, keep, reason } = entry as Record<string, unknown>;
    if (typeof id !== "string" || typeof keep !== "boolean" || typeof reason !== "string") return null;
    if (!isKeepReason(reason)) return null;
    // A verdict whose two halves disagree is not one we act on.
    if (keep !== (reason === "allowed")) return null;
    out.push({ id, keep, reason });
  }
  return out;
}

function isKeepReason(value: string): value is OfflineKeepReason {
  return (
    value === "allowed" ||
    value === "members-only" ||
    value === "catalogue-only" ||
    value === "read-online-only" ||
    value === "no-file" ||
    value === "not-found"
  );
}
