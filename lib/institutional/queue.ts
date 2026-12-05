// lib/institutional/queue.ts
// The admin membership queue as VIEWS over one read (Phase 3). Pure: the page
// fetches every row once, and the tabs, their counts and their order are all
// derived here — so a count and the list it labels cannot disagree, and
// "expired" can never be a stale stored flag (the 0179 rule).

import { DAY_MS, IDENTITY_REVERIFY_DAYS, isMembershipType } from "./policy";

/** Active memberships ending within this many days are "expiring soon". */
export const EXPIRING_SOON_DAYS = 30;

/** One membership as the queue shows it. `name` comes from the profile; it is display, never identity. */
export type QueueMembership = {
  userId: string;
  name: string | null;
  institutionalEmail: string;
  status: string;
  source: string;
  requestedType: string | null;
  membershipType: string | null;
  validFrom: string | null;
  validUntil: string | null;
  identityVerifiedAt: string;
  decidedBy: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  internalNote: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type QueueState = "pending" | "active" | "expiring" | "expired" | "suspended" | "rejected" | "unknown";

export const QUEUE_TABS = ["pending", "active", "expiring", "expired", "suspended", "rejected", "all"] as const;
export type QueueTab = (typeof QUEUE_TABS)[number];

export function isQueueTab(value: unknown): value is QueueTab {
  return typeof value === "string" && (QUEUE_TABS as readonly string[]).includes(value);
}

function time(value: string | null): number | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : null;
}

/** Where a row stands for the people deciding it. Expiry is derived from the clock on every read. */
export function queueState(m: Pick<QueueMembership, "status" | "membershipType" | "validUntil">, now: Date): QueueState {
  switch (m.status) {
    case "pending":
    case "suspended":
    case "rejected":
      return m.status;
    case "active": {
      if (!isMembershipType(m.membershipType)) return "unknown";
      if (m.validUntil === null) return "active";
      const until = time(m.validUntil);
      if (until === null) return "unknown";
      if (until <= now.getTime()) return "expired";
      return until - now.getTime() <= EXPIRING_SOON_DAYS * DAY_MS ? "expiring" : "active";
    }
    default:
      return "unknown";
  }
}

/**
 * The reader must sign in with Google again before an active membership
 * grants access (standing.ts → `reverify`). Shown so a librarian is not
 * surprised when an approved reader reports they still cannot read.
 */
export function identityStale(m: Pick<QueueMembership, "identityVerifiedAt">, now: Date): boolean {
  const at = time(m.identityVerifiedAt);
  return at === null || now.getTime() - at > IDENTITY_REVERIFY_DAYS * DAY_MS;
}

/** Does a row belong on a tab? "active" includes the ones expiring soon; "all" is everything. */
export function onTab(state: QueueState, tab: QueueTab): boolean {
  if (tab === "all") return true;
  if (tab === "active") return state === "active" || state === "expiring";
  return state === tab;
}

export function tabCounts(rows: readonly QueueMembership[], now: Date): Record<QueueTab, number> {
  const counts = Object.fromEntries(QUEUE_TABS.map((t) => [t, 0])) as Record<QueueTab, number>;
  for (const r of rows) {
    const state = queueState(r, now);
    for (const tab of QUEUE_TABS) if (onTab(state, tab)) counts[tab] += 1;
  }
  return counts;
}

/**
 * The order a tab is worked in: the oldest request first (fair, and the
 * partial index 0179 built for it); what ends soonest first where a term
 * matters; the latest decision first elsewhere. Ties end in the user id, so
 * the order is stable.
 */
export function sortForTab(rows: readonly QueueMembership[], tab: QueueTab): QueueMembership[] {
  const byId = (a: QueueMembership, b: QueueMembership) => a.userId.localeCompare(b.userId);
  const asc = (a: number | null, b: number | null) => (a ?? Infinity) - (b ?? Infinity);
  const copy = [...rows];
  if (tab === "pending") {
    return copy.sort((a, b) => asc(time(a.createdAt), time(b.createdAt)) || byId(a, b));
  }
  if (tab === "active" || tab === "expiring" || tab === "expired") {
    return copy.sort((a, b) => asc(time(a.validUntil), time(b.validUntil)) || byId(a, b));
  }
  return copy.sort((a, b) => (time(b.updatedAt) ?? 0) - (time(a.updatedAt) ?? 0) || byId(a, b));
}

/** Case-insensitive match on the name or the institutional address. */
export function matchesQuery(m: Pick<QueueMembership, "name" | "institutionalEmail">, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (m.name ?? "").toLowerCase().includes(q) || m.institutionalEmail.toLowerCase().includes(q);
}

/** The view one tab shows. */
export function tabView(rows: readonly QueueMembership[], tab: QueueTab, query: string, now: Date): QueueMembership[] {
  return sortForTab(
    rows.filter((r) => onTab(queueState(r, now), tab) && matchesQuery(r, query)),
    tab,
  );
}
