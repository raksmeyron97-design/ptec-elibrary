import { beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";

/**
 * The server half of Phase 2 against a recorded fake Supabase: what a
 * request may write, what a failed read must say, and what the sign-in
 * refresh may touch. The pure rules are in identity.test.ts and
 * standing.test.ts; this pins the wiring between them and the table.
 */

type Call = { table: string; op: string; payload?: unknown; filters: Array<[string, string, unknown]> };

const state = {
  calls: [] as Call[],
  row: null as Record<string, unknown> | null,
  readError: null as { code?: string; message: string } | null,
  insertError: null as { code?: string; message: string } | null,
  rowAfterConflict: null as Record<string, unknown> | null,
  amr: [] as unknown[],
  claimsCalls: 0,
};

function builder(table: string) {
  const call: Call = { table, op: "", filters: [] };
  state.calls.push(call);
  const b = {
    select() { call.op ||= "select"; return b; },
    insert(payload: unknown) { call.op = "insert"; call.payload = payload; return Promise.resolve({ error: table === "institutional_memberships" ? state.insertError : null }); },
    update(payload: unknown) { call.op = "update"; call.payload = payload; return b; },
    eq(col: string, v: unknown) { call.filters.push(["eq", col, v]); return b; },
    lt(col: string, v: unknown) { call.filters.push(["lt", col, v]); return b; },
    maybeSingle() {
      const conflictRead = state.insertError?.code === "23505" && state.calls.some((c) => c.op === "insert" && c.table === "institutional_memberships");
      return Promise.resolve({ data: conflictRead ? state.rowAfterConflict : state.row, error: state.readError });
    },
    then(resolve: (v: { error: null }) => void) { resolve({ error: null }); },
  };
  return b;
}

const service = { from: (t: string) => builder(t) };
const session = { auth: { getClaims: async () => { state.claimsCalls++; return { data: { claims: { amr: state.amr } }, error: null }; } } };

vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => service,
  createClient: async () => session,
}));

const { getMyMembership, getMembershipViewer, requestMembershipFor, refreshMembershipIdentity } = await import("./membership-server");

const ts = (d: Date) => Math.floor(d.getTime() / 1000);
const ptecIdentity = {
  provider: "google",
  id: "sub-1",
  identity_data: {
    iss: "https://accounts.google.com", sub: "sub-1", email: "a@ptec.edu.kh", email_verified: true, custom_claims: { hd: "ptec.edu.kh" },
  },
};
const user = (identities: unknown[] = [ptecIdentity]) =>
  ({ id: "user-1", identities, user_metadata: { custom_claims: { hd: "ptec.edu.kh" } } }) as unknown as User;

beforeEach(() => {
  state.calls = [];
  state.row = null;
  state.readError = null;
  state.insertError = null;
  state.rowAfterConflict = null;
  state.claimsCalls = 0;
  state.amr = [{ method: "oauth", timestamp: ts(new Date(Date.now() - 60_000)) }];
});

const inserts = () => state.calls.filter((c) => c.op === "insert" && c.table === "institutional_memberships");
const audits = () => state.calls.filter((c) => c.table === "activity_events");

describe("getMyMembership", () => {
  it("a failed read is unavailable — never 'no membership', never a request offer", async () => {
    state.readError = { code: "57014", message: "timeout" };
    expect(await getMyMembership(user())).toEqual({ state: "unavailable" });
  });

  it("reads the row by the session's user id, never the internal note or the decider", async () => {
    await getMyMembership(user());
    const read = state.calls.find((c) => c.table === "institutional_memberships")!;
    expect(read.filters).toContainEqual(["eq", "user_id", "user-1"]);
  });

  it("returns the reader's own verified address", async () => {
    const r = await getMyMembership(user());
    expect(r).toEqual({ state: "ok", standing: { kind: "can_request" }, workspaceEmail: "a@ptec.edu.kh" });
  });
});

describe("requestMembershipFor", () => {
  it("creates exactly one pending row, every identity field from GoTrue", async () => {
    const r = await requestMembershipFor(user(), "staff");
    expect(r.result).toBe("requested");
    expect(inserts()).toHaveLength(1);
    const payload = inserts()[0].payload as Record<string, unknown>;
    expect(payload).toMatchObject({
      user_id: "user-1",
      google_sub: "sub-1",
      workspace_domain: "ptec.edu.kh",
      institutional_email: "a@ptec.edu.kh",
      requested_type: "staff",
      status: "pending",
      source: "manual",
    });
    expect(typeof payload.identity_verified_at).toBe("string");
    // A reader never writes a decision.
    for (const k of ["membership_type", "valid_from", "valid_until", "decided_by", "decided_at", "internal_note", "version"]) {
      expect(payload, k).not.toHaveProperty(k);
    }
    expect(audits()[0].payload).toMatchObject({ event_type: "membership", event_status: "success", metadata: { action: "request", requested_type: "staff", code: "requested" } });
  });

  it("refuses a password session (no Google sign-in): no row, an audited denial", async () => {
    state.amr = [{ method: "password", timestamp: ts(new Date()) }];
    const r = await requestMembershipFor(user(), "student");
    expect(r.result).toBe("not_eligible");
    expect(inserts()).toHaveLength(0);
    expect(audits()[0].payload).toMatchObject({ event_status: "denied", metadata: { code: "google_sign_in_required" } });
  });

  it("refuses Gmail even when user_metadata claims a PTEC hd", async () => {
    const gmail = { ...ptecIdentity, identity_data: { ...ptecIdentity.identity_data, email: "x@gmail.com", custom_claims: undefined } };
    const r = await requestMembershipFor(user([gmail]), "student");
    expect(r.result).toBe("not_eligible");
    expect(inserts()).toHaveLength(0);
  });

  it("a reader who already has a row is not given a second one", async () => {
    state.row = { google_sub: "sub-1", status: "pending", requested_type: "student", membership_type: null, valid_until: null, identity_verified_at: new Date().toISOString(), created_at: new Date().toISOString() };
    const r = await requestMembershipFor(user(), "student");
    expect(r.result).toBe("not_eligible");
    expect(inserts()).toHaveLength(0);
  });

  it("a unique violation from a double press replays the existing request", async () => {
    state.insertError = { code: "23505", message: "duplicate key" };
    state.rowAfterConflict = { google_sub: "sub-1", status: "pending", requested_type: "student", membership_type: null, valid_until: null, identity_verified_at: new Date().toISOString(), created_at: new Date().toISOString() };
    const r = await requestMembershipFor(user(), "student");
    expect(r.result).toBe("already");
  });

  it("a unique violation with no row of this reader means the identity backs someone else", async () => {
    state.insertError = { code: "23505", message: "duplicate key" };
    const r = await requestMembershipFor(user(), "student");
    expect(r).toEqual({ result: "identity_in_use" });
  });

  it("any other insert error is unavailable", async () => {
    state.insertError = { code: "XX000", message: "boom" };
    expect((await requestMembershipFor(user(), "student")).result).toBe("unavailable");
  });
});

describe("refreshMembershipIdentity", () => {
  it("moves only THIS user's row for THIS identity, and only forward in time", async () => {
    await refreshMembershipIdentity(session as never, user());
    const upd = state.calls.find((c) => c.op === "update")!;
    expect(upd.table).toBe("institutional_memberships");
    expect(Object.keys(upd.payload as object).sort()).toEqual(["identity_verified_at", "institutional_email", "workspace_domain"]);
    expect(upd.filters).toContainEqual(["eq", "user_id", "user-1"]);
    expect(upd.filters).toContainEqual(["eq", "google_sub", "sub-1"]);
    expect(upd.filters.some(([op, col]) => op === "lt" && col === "identity_verified_at")).toBe(true);
    expect(inserts()).toHaveLength(0);
  });

  it("does nothing when the sign-in was not Google, or the identity is not PTEC", async () => {
    state.amr = [{ method: "password", timestamp: ts(new Date()) }];
    await refreshMembershipIdentity(session as never, user());
    const gmail = { ...ptecIdentity, identity_data: { ...ptecIdentity.identity_data, custom_claims: undefined } };
    state.amr = [{ method: "oauth", timestamp: ts(new Date()) }];
    await refreshMembershipIdentity(session as never, user([gmail]));
    expect(state.calls).toHaveLength(0);
  });

  it("never throws", async () => {
    const broken = { auth: { getClaims: async () => { throw new Error("network"); } } };
    await expect(refreshMembershipIdentity(broken as never, user())).resolves.toBeUndefined();
  });
});

describe("getMembershipViewer (the book routes' per-request read)", () => {
  const DAY = 86_400_000;
  const activeRow = (verifiedDaysAgo: number) => ({
    google_sub: "sub-1", status: "active", requested_type: "student", membership_type: "student",
    valid_until: new Date(Date.now() + 30 * DAY).toISOString(),
    identity_verified_at: new Date(Date.now() - verifiedDaysAgo * DAY).toISOString(),
    created_at: new Date(Date.now() - 400 * DAY).toISOString(),
  });

  it("an active, recently verified member costs one query and no second GoTrue call", async () => {
    state.row = activeRow(10);
    const v = await getMembershipViewer(user());
    expect(v).toMatchObject({ kind: "signed_in", standing: { kind: "active", type: "student" } });
    expect(state.claimsCalls).toBe(0);
    expect(state.calls.filter((c) => c.table === "institutional_memberships")).toHaveLength(1);
  });

  it("a stale record is carried by this session's Google sign-in — asked for only then", async () => {
    state.row = activeRow(200);
    const v = await getMembershipViewer(user());
    expect(v).toMatchObject({ kind: "signed_in", standing: { kind: "active" } });
    expect(state.claimsCalls).toBe(1);
  });

  it("a stale record with a password session is reverify, never active", async () => {
    state.row = activeRow(200);
    state.amr = [{ method: "password", timestamp: ts(new Date()) }];
    expect(await getMembershipViewer(user())).toMatchObject({ kind: "signed_in", standing: { kind: "reverify" } });
  });

  it("a suspended row is suspended whatever the session says, without asking GoTrue", async () => {
    state.row = { ...activeRow(1), status: "suspended" };
    expect(await getMembershipViewer(user())).toMatchObject({ standing: { kind: "suspended" } });
    expect(state.claimsCalls).toBe(0);
  });

  it("a failed read is unavailable — never 'not a member'", async () => {
    state.readError = { code: "57014", message: "timeout" };
    expect(await getMembershipViewer(user())).toEqual({ kind: "unavailable" });
  });
});
