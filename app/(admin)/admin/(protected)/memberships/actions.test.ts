import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * decideMembership against a recorded fake database: the order of its
 * checks, what it writes, and what it refuses. The rules themselves are
 * pinned in lib/institutional/decision.test.ts; this pins the wiring.
 */

const ME = "00000000-0000-4000-8000-00000000000a";
const READER = "00000000-0000-4000-8000-00000000000b";

type Call = { table: string; op: string; payload?: unknown; filters: Array<[string, unknown]> };

const db = {
  calls: [] as Call[],
  row: null as Record<string, unknown> | null,
  readError: null as { message: string } | null,
  /** What the compare-and-set update returns. */
  updateResult: null as { data: unknown; error: { message: string } | null } | null,
};

function builder(table: string) {
  const call: Call = { table, op: "", filters: [] };
  db.calls.push(call);
  const b = {
    select() { call.op ||= "select"; return b; },
    update(payload: unknown) { call.op = "update"; call.payload = payload; return b; },
    eq(col: string, v: unknown) { call.filters.push([col, v]); return b; },
    maybeSingle() { return Promise.resolve({ data: db.row, error: db.readError }); },
    then(resolve: (v: unknown) => void) {
      resolve(db.updateResult ?? { data: [{ version: (db.row?.version as number) + 1 }], error: null });
    },
  };
  return b;
}

const requireAction = vi.fn(async () => ({ supabase: { from: (t: string) => builder(t) }, userId: ME }));
const logAdminAction = vi.fn(async () => {});

vi.mock("@/lib/admin/route-guard", () => ({ requireAction }));
vi.mock("@/app/actions/audit", () => ({ logAdminAction }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const { decideMembership } = await import("./actions");

const pending = () => ({ user_id: READER, status: "pending", requested_type: "student", membership_type: null, valid_until: null, version: 3 });

beforeEach(() => {
  vi.stubEnv("INSTITUTIONAL_ACCESS", "on");
  db.calls = [];
  db.row = pending();
  db.readError = null;
  db.updateResult = null;
  requireAction.mockClear();
  logAdminAction.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

const updates = () => db.calls.filter((c) => c.op === "update");

describe("decideMembership", () => {
  it("does nothing at all while the switch is off — not even the guard", async () => {
    vi.stubEnv("INSTITUTIONAL_ACCESS", "off");
    expect(await decideMembership({ userId: READER, action: "approve", expectedVersion: 3 })).toEqual({ ok: false, error: "disabled" });
    expect(requireAction).not.toHaveBeenCalled();
    expect(db.calls).toHaveLength(0);
  });

  it("asks the registry for memberships.decide before reading anything", async () => {
    await decideMembership({ userId: READER, action: "approve", expectedVersion: 3 });
    expect(requireAction).toHaveBeenCalledWith("memberships.decide");
  });

  it("refuses malformed input before reading", async () => {
    for (const bad of [
      { userId: "not-a-uuid", action: "approve", expectedVersion: 3 },
      { userId: READER, action: "delete", expectedVersion: 3 },
      { userId: READER, action: "approve", expectedVersion: 0 },
      { userId: READER, action: "approve", expectedVersion: 1.5 },
      { userId: READER, action: "approve", expectedVersion: 3, note: 42 },
    ]) {
      expect(await decideMembership(bad as never), JSON.stringify(bad)).toEqual({ ok: false, error: "invalid" });
    }
    expect(db.calls).toHaveLength(0);
  });

  it("approves by compare-and-set on the version the librarian saw, and audits it", async () => {
    const r = await decideMembership({ userId: READER, action: "approve", expectedVersion: 3 });
    expect(r).toEqual({ ok: true, status: "active", version: 4 });
    expect(updates()).toHaveLength(1);
    const u = updates()[0];
    expect(u.table).toBe("institutional_memberships");
    expect(u.filters).toEqual([["user_id", READER], ["version", 3]]);
    expect(u.payload).toMatchObject({ status: "active", membership_type: "student", decided_by: ME, version: 4 });
    expect(logAdminAction).toHaveBeenCalledWith(
      ME,
      "membership.approve",
      "institutional_memberships",
      READER,
      expect.objectContaining({ from: "pending", to: "active", type: "student", requestedType: "student" }),
    );
  });

  it("a page older than the row is refused before anything is planned", async () => {
    expect(await decideMembership({ userId: READER, action: "approve", expectedVersion: 2 })).toEqual({ ok: false, error: "stale", version: 3 });
    expect(updates()).toHaveLength(0);
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("a write that loses the race to another librarian is stale, not saved", async () => {
    db.updateResult = { data: [], error: null };
    expect(await decideMembership({ userId: READER, action: "approve", expectedVersion: 3 })).toEqual({ ok: false, error: "stale" });
    expect(logAdminAction).not.toHaveBeenCalled();
  });

  it("refuses your own membership without writing", async () => {
    db.row = { ...pending(), user_id: ME };
    expect(await decideMembership({ userId: ME, action: "approve", expectedVersion: 3 })).toEqual({ ok: false, error: "self_decision" });
    expect(updates()).toHaveLength(0);
  });

  it("a failed read is a failure, and a missing row is not_found", async () => {
    db.readError = { message: "timeout" };
    expect(await decideMembership({ userId: READER, action: "approve", expectedVersion: 3 })).toEqual({ ok: false, error: "failed" });
    db.readError = null;
    db.row = null;
    expect(await decideMembership({ userId: READER, action: "approve", expectedVersion: 3 })).toEqual({ ok: false, error: "not_found" });
  });

  it("the audit row carries no note text, no address and no name", async () => {
    await decideMembership({ userId: READER, action: "reject", expectedVersion: 3, note: "Student ID did not match the roster" });
    const meta = JSON.stringify((logAdminAction.mock.calls[0] as unknown[])[4]);
    expect(meta).not.toMatch(/roster|@|Reader/);
    expect(meta).toMatch(/"noteChanged":true/);
  });
});
