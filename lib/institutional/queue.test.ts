import { describe, expect, it } from "vitest";
import { QUEUE_TABS, identityStale, matchesQuery, queueState, sortForTab, tabCounts, tabView, type QueueMembership } from "./queue";

const NOW = new Date("2026-12-05T03:00:00Z");
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();

let seq = 0;
const m = (over: Partial<QueueMembership> = {}): QueueMembership => {
  seq += 1;
  return {
    userId: `00000000-0000-4000-8000-${String(seq).padStart(12, "0")}`,
    name: `Reader ${seq}`,
    institutionalEmail: `r${seq}@ptec.edu.kh`,
    status: "pending",
    source: "manual",
    requestedType: "student",
    membershipType: null,
    validFrom: null,
    validUntil: null,
    identityVerifiedAt: days(-1),
    decidedBy: null,
    decidedByName: null,
    decidedAt: null,
    internalNote: null,
    version: 1,
    createdAt: days(-2),
    updatedAt: days(-2),
    ...over,
  };
};

describe("queueState — expiry is derived from the clock, never stored", () => {
  it("an active row whose term has passed is expired (inclusive at the instant)", () => {
    expect(queueState(m({ status: "active", membershipType: "student", validUntil: NOW.toISOString() }), NOW)).toBe("expired");
    expect(queueState(m({ status: "active", membershipType: "student", validUntil: days(-5) }), NOW)).toBe("expired");
  });

  it("ending within 30 days is 'expiring'; beyond that, and open-ended, 'active'", () => {
    expect(queueState(m({ status: "active", membershipType: "student", validUntil: days(30) }), NOW)).toBe("expiring");
    expect(queueState(m({ status: "active", membershipType: "student", validUntil: days(31) }), NOW)).toBe("active");
    expect(queueState(m({ status: "active", membershipType: "staff", validUntil: null }), NOW)).toBe("active");
  });

  it("a row this code cannot read is 'unknown', never 'active'", () => {
    expect(queueState(m({ status: "active", membershipType: null }), NOW)).toBe("unknown");
    expect(queueState(m({ status: "active", membershipType: "staff", validUntil: "not a date" }), NOW)).toBe("unknown");
    expect(queueState(m({ status: "approved" }), NOW)).toBe("unknown");
  });
});

describe("identityStale — the 180-day Workspace rule, shown to the librarian", () => {
  it("is stale past 180 days, or when the date is unreadable", () => {
    expect(identityStale(m({ identityVerifiedAt: days(-180) }), NOW)).toBe(false);
    expect(identityStale(m({ identityVerifiedAt: days(-181) }), NOW)).toBe(true);
    expect(identityStale(m({ identityVerifiedAt: "garbage" }), NOW)).toBe(true);
  });
});

describe("tabs are views over one read", () => {
  const rows = [
    m({ status: "pending" }),
    m({ status: "active", membershipType: "student", validUntil: days(200) }),
    m({ status: "active", membershipType: "student", validUntil: days(10) }),
    m({ status: "active", membershipType: "student", validUntil: days(-1) }),
    m({ status: "suspended", membershipType: "staff" }),
    m({ status: "rejected" }),
  ];

  it("every count is the length of the list it labels", () => {
    const counts = tabCounts(rows, NOW);
    for (const tab of QUEUE_TABS) expect(counts[tab], tab).toBe(tabView(rows, tab, "", NOW).length);
  });

  it("'active' includes the ones ending soon; 'all' is everything", () => {
    expect(tabCounts(rows, NOW)).toMatchObject({ pending: 1, active: 2, expiring: 1, expired: 1, suspended: 1, rejected: 1, all: 6 });
  });
});

describe("order", () => {
  it("the waiting list is oldest request first", () => {
    const newer = m({ createdAt: days(-1) });
    const older = m({ createdAt: days(-9) });
    expect(sortForTab([newer, older], "pending").map((r) => r.userId)).toEqual([older.userId, newer.userId]);
  });

  it("terms are worked soonest-ending first, with open-ended last", () => {
    const open = m({ status: "active", membershipType: "staff", validUntil: null });
    const late = m({ status: "active", membershipType: "student", validUntil: days(300) });
    const soon = m({ status: "active", membershipType: "student", validUntil: days(40) });
    expect(sortForTab([open, late, soon], "active").map((r) => r.userId)).toEqual([soon.userId, late.userId, open.userId]);
  });

  it("ties end in the user id, so the order is stable", () => {
    const a = m({ createdAt: days(-3) });
    const b = m({ createdAt: days(-3) });
    expect(sortForTab([b, a], "pending")).toEqual(sortForTab([a, b], "pending"));
  });
});

describe("search", () => {
  it("matches the name or the PTEC address, case-insensitively", () => {
    const r = m({ name: "Sok Dara", institutionalEmail: "sok.dara@ptec.edu.kh" });
    expect(matchesQuery(r, "DARA")).toBe(true);
    expect(matchesQuery(r, "sok.dara@")).toBe(true);
    expect(matchesQuery(r, "chan")).toBe(false);
    expect(matchesQuery(m({ name: null }), "")).toBe(true);
  });
});
