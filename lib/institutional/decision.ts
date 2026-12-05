// lib/institutional/decision.ts
// What a person may decide about one membership, as a pure function of the
// row they read, who they are, and what they asked for (Phase 3).
//
// ONE transition table. The planner refuses anything not in it, and the
// admin queue draws its buttons from the same table (`allowedActions`), so a
// control on the page and the action behind it cannot disagree.
//
//   approve    pending   → active     type + term required (student ≤ 365 days)
//   reject     pending   → rejected
//   suspend    active    → suspended  (in date or expired)
//   reactivate suspended → active     a fresh term
//   renew      active    → active     a fresh term (in date or expired)
//   reopen     rejected  → pending    back to the queue for another look
//
// Three rules ride on every decision:
//
//  * Nobody decides their own membership (owner decision Q-B). 0179 makes it
//    a CHECK constraint (`decided_by <> user_id`); this refuses it first, with
//    a reason a person can read, and the queue omits the controls.
//  * A student term ends at most STUDENT_TERM_DAYS after the decision (Q-F),
//    and defaults to exactly that. Staff and "other" may be open-ended
//    (0179's own reading); a date given for them must still be sane.
//  * A term is a calendar DATE, read as the end of that day in Phnom Penh,
//    because that is what a librarian means by "valid until 30 June".
//
// Nothing here reads a clock, a database or the identity: `now` and the row
// are handed in, so every rule is testable offline.

import { DAY_MS, STUDENT_TERM_DAYS, isMembershipType, type MembershipType } from "./policy";

export const MEMBERSHIP_ACTIONS = ["approve", "reject", "suspend", "reactivate", "renew", "reopen"] as const;
export type MembershipAction = (typeof MEMBERSHIP_ACTIONS)[number];

export function isMembershipAction(value: unknown): value is MembershipAction {
  return typeof value === "string" && (MEMBERSHIP_ACTIONS as readonly string[]).includes(value);
}

export type MembershipStatus = "pending" | "active" | "suspended" | "rejected";

/** Where each action may start, and where it lands. The whole state machine. */
export const TRANSITIONS: Readonly<Record<MembershipAction, { from: MembershipStatus; to: MembershipStatus }>> = {
  approve: { from: "pending", to: "active" },
  reject: { from: "pending", to: "rejected" },
  suspend: { from: "active", to: "suspended" },
  reactivate: { from: "suspended", to: "active" },
  renew: { from: "active", to: "active" },
  reopen: { from: "rejected", to: "pending" },
};

/** Actions that set a type and a term, and therefore take those inputs. */
export const TERM_ACTIONS: readonly MembershipAction[] = ["approve", "reactivate", "renew"];

/** A typo guard for open-ended types, not a policy: nobody means 2205. */
export const MAX_TERM_YEARS = 10;
export const NOTE_MAX = 1000;
/** Phnom Penh has no daylight saving; a term date ends at 23:59:59 here. */
const PHNOM_PENH_OFFSET = "+07:00";

/** The row columns a decision reads. */
export type DecisionRow = {
  user_id: string;
  status: string;
  requested_type: string | null;
  membership_type: string | null;
  valid_until: string | null;
  version: number;
};

export type DecisionRequest = {
  action: MembershipAction;
  row: DecisionRow;
  actorId: string;
  now: Date;
  /** For approve/reactivate/renew. Absent → the requested type (approve) or the current one. */
  type?: string | null;
  /** `YYYY-MM-DD`, or empty for the default (student: the full term; others: open-ended). */
  validUntil?: string | null;
  /** Staff-only note. `undefined` leaves the stored note alone; an empty string clears it. */
  note?: string | null;
};

export type DecisionRefusal =
  | "self_decision"
  | "wrong_status"
  | "type_required"
  | "invalid_date"
  | "term_in_past"
  | "student_term_too_long"
  | "term_too_long"
  | "note_too_long";

export type DecisionPlan =
  | {
      ok: true;
      from: MembershipStatus;
      to: MembershipStatus;
      /** Exactly the columns to write — never user_id, google_sub, identity or version. */
      patch: Record<string, string | null>;
      type: MembershipType | null;
      validUntil: string | null;
    }
  | { ok: false; reason: DecisionRefusal };

/** The calendar date in Phnom Penh of an instant, as `YYYY-MM-DD`. */
export function phnomPenhDate(at: Date): string {
  return new Date(at.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** End of a Phnom Penh calendar day, as an ISO instant — or null for anything that is not a real date. */
export function endOfTermDay(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const at = new Date(`${date}T23:59:59${PHNOM_PENH_OFFSET}`);
  // Reject 2026-02-30 and friends, which Date would roll forward silently.
  if (!Number.isFinite(at.getTime()) || phnomPenhDate(at) !== date) return null;
  return at.toISOString();
}

/** The last date a term decided at `now` may run to, for this type. */
export function latestTermDate(type: MembershipType, now: Date): string {
  const days = type === "student" ? STUDENT_TERM_DAYS : MAX_TERM_YEARS * 365;
  return phnomPenhDate(new Date(now.getTime() + days * DAY_MS));
}

/** The date a term form starts from: a student's full term, nothing for the others. */
export function defaultTermDate(type: MembershipType, now: Date): string | null {
  return type === "student" ? latestTermDate("student", now) : null;
}

type Term = { ok: true; validUntil: string | null } | { ok: false; reason: DecisionRefusal };

/** Resolve the term a decision sets. */
export function resolveTerm(type: MembershipType, requested: string | null | undefined, now: Date): Term {
  const date = requested?.trim() || defaultTermDate(type, now);
  if (!date) return { ok: true, validUntil: null };
  const end = endOfTermDay(date);
  if (!end) return { ok: false, reason: "invalid_date" };
  // At least tomorrow: a term that lapses tonight is a typo, not a decision.
  if (date <= phnomPenhDate(now)) return { ok: false, reason: "term_in_past" };
  if (date > latestTermDate(type, now)) {
    return { ok: false, reason: type === "student" ? "student_term_too_long" : "term_too_long" };
  }
  return { ok: true, validUntil: end };
}

function noteValue(note: string | null | undefined): { ok: true; value: string | null | undefined } | { ok: false } {
  if (note === undefined) return { ok: true, value: undefined };
  const trimmed = (note ?? "").trim();
  if (trimmed.length > NOTE_MAX) return { ok: false };
  return { ok: true, value: trimmed || null };
}

/**
 * The actions this actor may take on this row now — the buttons the queue
 * draws. Derived from TRANSITIONS, so it is the planner's own answer.
 */
export function allowedActions(row: Pick<DecisionRow, "user_id" | "status">, actorId: string): MembershipAction[] {
  if (row.user_id === actorId) return [];
  return MEMBERSHIP_ACTIONS.filter((a) => TRANSITIONS[a].from === row.status);
}

/** Plan one decision. Refuses, with a reason, anything the table or the rules do not allow. */
export function planDecision(req: DecisionRequest): DecisionPlan {
  const { action, row, actorId, now } = req;
  if (row.user_id === actorId) return { ok: false, reason: "self_decision" };

  const step = TRANSITIONS[action];
  if (row.status !== step.from) return { ok: false, reason: "wrong_status" };

  const note = noteValue(req.note);
  if (!note.ok) return { ok: false, reason: "note_too_long" };

  const at = now.toISOString();
  const patch: Record<string, string | null> = { status: step.to };
  if (note.value !== undefined) patch.internal_note = note.value;

  let type: MembershipType | null = null;
  let validUntil: string | null = null;

  if (TERM_ACTIONS.includes(action)) {
    const fallback = action === "approve" ? row.requested_type : row.membership_type;
    const asked = req.type ?? fallback;
    if (!isMembershipType(asked)) return { ok: false, reason: "type_required" };
    type = asked;
    const term = resolveTerm(type, req.validUntil, now);
    if (!term.ok) return term;
    validUntil = term.validUntil;
    Object.assign(patch, {
      membership_type: type,
      valid_from: at,
      valid_until: validUntil,
      decided_by: actorId,
      decided_at: at,
    });
  } else if (action === "reopen") {
    // Back to the queue: the earlier decision is history (the audit row), not state.
    Object.assign(patch, { membership_type: null, valid_from: null, valid_until: null, decided_by: null, decided_at: null });
  } else {
    // reject, suspend: a decision, recorded; type and term stay so a suspension can be lifted.
    Object.assign(patch, { decided_by: actorId, decided_at: at });
    type = isMembershipType(row.membership_type) ? row.membership_type : null;
    validUntil = row.valid_until;
  }

  return { ok: true, from: step.from, to: step.to, patch, type, validUntil };
}
