import { describe, expect, it } from "vitest";
import {
  MEMBERSHIP_ACTIONS,
  TRANSITIONS,
  allowedActions,
  defaultTermDate,
  endOfTermDay,
  latestTermDate,
  phnomPenhDate,
  planDecision,
  resolveTerm,
  type DecisionRow,
  type MembershipAction,
} from "./decision";

// 10:00 in Phnom Penh on 5 December 2026.
const NOW = new Date("2026-12-05T03:00:00Z");
const ME = "00000000-0000-4000-8000-00000000000a";
const READER = "00000000-0000-4000-8000-00000000000b";

const row = (over: Partial<DecisionRow> = {}): DecisionRow => ({
  user_id: READER,
  status: "pending",
  requested_type: "student",
  membership_type: null,
  valid_until: null,
  version: 1,
  ...over,
});

const plan = (action: MembershipAction, r: DecisionRow, extra: Partial<Parameters<typeof planDecision>[0]> = {}) =>
  planDecision({ action, row: r, actorId: ME, now: NOW, ...extra });

describe("term dates are Phnom Penh calendar days", () => {
  it("reads the date in Phnom Penh, not UTC", () => {
    // 20:00 UTC on the 5th is already the 6th in Phnom Penh.
    expect(phnomPenhDate(new Date("2026-12-05T20:00:00Z"))).toBe("2026-12-06");
  });

  it("a term date ends at 23:59:59 that day in Phnom Penh", () => {
    expect(endOfTermDay("2027-06-30")).toBe("2027-06-30T16:59:59.000Z");
  });

  it("refuses dates that do not exist, and anything that is not a bare date", () => {
    for (const bad of ["2027-02-30", "2027-13-01", "2027-6-30", "30/06/2027", "2027-06-30T00:00:00Z", ""]) {
      expect(endOfTermDay(bad), bad).toBeNull();
    }
  });

  it("a student term defaults to, and is capped at, one year from today (Q-F)", () => {
    expect(defaultTermDate("student", NOW)).toBe("2027-12-05");
    expect(latestTermDate("student", NOW)).toBe("2027-12-05");
  });

  it("staff and other are open-ended by default", () => {
    expect(defaultTermDate("staff", NOW)).toBeNull();
    expect(defaultTermDate("other", NOW)).toBeNull();
    expect(resolveTerm("staff", "", NOW)).toEqual({ ok: true, validUntil: null });
  });
});

describe("resolveTerm", () => {
  it("defaults a student to the full year", () => {
    expect(resolveTerm("student", null, NOW)).toEqual({ ok: true, validUntil: endOfTermDay("2027-12-05") });
  });

  it("allows a shorter student term, never a longer one", () => {
    expect(resolveTerm("student", "2027-06-30", NOW)).toEqual({ ok: true, validUntil: endOfTermDay("2027-06-30") });
    expect(resolveTerm("student", "2027-12-06", NOW)).toEqual({ ok: false, reason: "student_term_too_long" });
  });

  it("a term must end tomorrow at the earliest", () => {
    expect(resolveTerm("student", "2026-12-05", NOW)).toEqual({ ok: false, reason: "term_in_past" });
    expect(resolveTerm("staff", "2026-01-01", NOW)).toEqual({ ok: false, reason: "term_in_past" });
    expect(resolveTerm("student", "2026-12-06", NOW).ok).toBe(true);
  });

  it("an open-ended type still refuses a year that is plainly a typo", () => {
    expect(resolveTerm("staff", "2030-01-01", NOW).ok).toBe(true);
    expect(resolveTerm("staff", "2205-01-01", NOW)).toEqual({ ok: false, reason: "term_too_long" });
  });

  it("refuses a malformed date rather than guessing", () => {
    expect(resolveTerm("staff", "next june", NOW)).toEqual({ ok: false, reason: "invalid_date" });
  });
});

describe("nobody decides their own membership (Q-B)", () => {
  it.each(MEMBERSHIP_ACTIONS)("%s on your own row is refused", (action) => {
    const own = row({ user_id: ME, status: TRANSITIONS[action].from, membership_type: "staff" });
    expect(plan(action, own)).toEqual({ ok: false, reason: "self_decision" });
  });

  it("and the queue offers no control on your own row", () => {
    for (const status of ["pending", "active", "suspended", "rejected"]) {
      expect(allowedActions({ user_id: ME, status }, ME)).toEqual([]);
    }
  });
});

describe("the transition table is the only way through", () => {
  const STATUSES = ["pending", "active", "suspended", "rejected", "bogus"];

  it.each(MEMBERSHIP_ACTIONS)("%s is planned only from its own starting status", (action) => {
    for (const status of STATUSES) {
      const p = plan(action, row({ status, membership_type: "staff" }));
      if (status === TRANSITIONS[action].from) expect(p.ok, status).toBe(true);
      else expect(p, status).toEqual({ ok: false, reason: "wrong_status" });
    }
  });

  it("the queue's buttons are exactly the planner's allowed actions", () => {
    for (const status of STATUSES) {
      const offered = allowedActions({ user_id: READER, status }, ME);
      for (const action of MEMBERSHIP_ACTIONS) {
        const p = plan(action, row({ status, membership_type: "staff" }));
        expect(offered.includes(action), `${status}/${action}`).toBe(p.ok);
      }
    }
  });
});

describe("what each decision writes", () => {
  const IDENTITY = ["user_id", "google_sub", "institutional_email", "workspace_domain", "identity_verified_at", "version", "source"];

  it("no decision ever writes an identity column, the version or the source", () => {
    for (const action of MEMBERSHIP_ACTIONS) {
      const p = plan(action, row({ status: TRANSITIONS[action].from, membership_type: "staff" }), { note: "x" });
      if (!p.ok) throw new Error(action);
      for (const col of IDENTITY) expect(p.patch, `${action}:${col}`).not.toHaveProperty(col);
    }
  });

  it("approve: the requested type, a full student year, and who decided when", () => {
    const p = plan("approve", row());
    expect(p).toMatchObject({ ok: true, from: "pending", to: "active", type: "student" });
    if (!p.ok) return;
    expect(p.patch).toEqual({
      status: "active",
      membership_type: "student",
      valid_from: NOW.toISOString(),
      valid_until: endOfTermDay("2027-12-05"),
      decided_by: ME,
      decided_at: NOW.toISOString(),
    });
  });

  it("approve: the librarian may choose another type than the one requested", () => {
    const p = plan("approve", row(), { type: "staff", validUntil: "" });
    expect(p).toMatchObject({ ok: true, type: "staff", validUntil: null });
  });

  it("approve: a request with no readable type needs one chosen", () => {
    expect(plan("approve", row({ requested_type: null }))).toEqual({ ok: false, reason: "type_required" });
    expect(plan("approve", row(), { type: "professor" })).toEqual({ ok: false, reason: "type_required" });
  });

  it("an active row always carries a type and a decision — 0179's CHECK, met by construction", () => {
    for (const action of ["approve", "reactivate", "renew"] as const) {
      const p = plan(action, row({ status: TRANSITIONS[action].from, membership_type: "student" }));
      if (!p.ok) throw new Error(action);
      expect(p.patch.membership_type).toBeTruthy();
      expect(p.patch.decided_at).toBeTruthy();
      // and an active student always expires
      expect(p.patch.valid_until).toBeTruthy();
    }
  });

  it("reject and suspend record the decision and keep type and term", () => {
    const s = plan("suspend", row({ status: "active", membership_type: "staff", valid_until: "2027-01-01T00:00:00Z" }));
    expect(s).toMatchObject({ ok: true, patch: { status: "suspended", decided_by: ME, decided_at: NOW.toISOString() } });
    if (s.ok) {
      expect(s.patch).not.toHaveProperty("membership_type");
      expect(s.patch).not.toHaveProperty("valid_until");
    }
    expect(plan("reject", row())).toMatchObject({ ok: true, patch: { status: "rejected", decided_by: ME } });
  });

  it("renew works on an expired membership and starts a fresh term today", () => {
    const p = plan("renew", row({ status: "active", membership_type: "student", valid_until: "2026-01-01T00:00:00Z" }));
    expect(p).toMatchObject({ ok: true, from: "active", to: "active", patch: { valid_from: NOW.toISOString(), valid_until: endOfTermDay("2027-12-05") } });
  });

  it("reactivate keeps the type unless another is chosen", () => {
    expect(plan("reactivate", row({ status: "suspended", membership_type: "other" }))).toMatchObject({ ok: true, type: "other" });
  });

  it("reopen sends a declined request back to the queue and clears the old decision", () => {
    const p = plan("reopen", row({ status: "rejected" }));
    expect(p).toMatchObject({
      ok: true,
      to: "pending",
      patch: { status: "pending", membership_type: null, valid_from: null, valid_until: null, decided_by: null, decided_at: null },
    });
  });
});

describe("the staff note", () => {
  it("is left alone when not sent", () => {
    const p = plan("reject", row());
    expect(p.ok && "internal_note" in p.patch).toBe(false);
  });

  it("is trimmed when sent, and an empty one clears it", () => {
    expect(plan("reject", row(), { note: "  duplicate account  " })).toMatchObject({ ok: true, patch: { internal_note: "duplicate account" } });
    expect(plan("reject", row(), { note: "   " })).toMatchObject({ ok: true, patch: { internal_note: null } });
  });

  it("is refused past 0179's 1,000 characters", () => {
    expect(plan("reject", row(), { note: "x".repeat(1001) })).toEqual({ ok: false, reason: "note_too_long" });
    expect(plan("reject", row(), { note: "x".repeat(1000) }).ok).toBe(true);
  });
});
