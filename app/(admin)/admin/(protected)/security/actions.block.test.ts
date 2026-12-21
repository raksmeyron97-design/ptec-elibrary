import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  audit: vi.fn(),
  log: vi.fn(),
  addBlock: vi.fn(),
  removeBlock: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "cf-connecting-ip": "203.0.113.9" }) }));
vi.mock("@/lib/auth/requireAdmin", () => ({ requireAdmin: m.requireAdmin }));
vi.mock("@/app/actions/audit", () => ({ logAdminAction: m.audit }));
vi.mock("@/lib/security-log", () => ({ logSecurityEvent: m.log }));
vi.mock("@/lib/security/blocks", () => ({ addBlock: m.addBlock, removeBlock: m.removeBlock }));

import { FakeDb } from "@/lib/security/fake-postgrest";
import { hashIp } from "@/lib/security/client-hash";
import { blockClient, unblockClient } from "./actions";

const REF = "SEC-2026-12-21-001";
const BLOCK = "6f1c1d1e-0000-4000-8000-00000000000b";

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-secret");
  m.requireAdmin.mockResolvedValue({
    supabase: new FakeDb({ security_incidents: [{ id: "inc-1", reference: REF, status: "open", severity: 2, title: "t" }] }),
    userId: "admin-1",
  });
  m.addBlock.mockResolvedValue({ ok: true, id: BLOCK, handle: "#a3f9", expiresAt: "2026-12-21T11:00:00.000Z" });
  m.removeBlock.mockResolvedValue({ ok: true, handle: "#a3f9", incidentId: "inc-1" });
});

describe("blockClient", () => {
  it("places the block, audits it on the incident, and records the handle only", async () => {
    expect(await blockClient(REF, 7, "1h")).toEqual({ success: true });
    expect(m.addBlock.mock.calls[0][1]).toMatchObject({ eventId: 7, duration: "1h", adminId: "admin-1", ownHash: hashIp("203.0.113.9") });
    expect(m.audit).toHaveBeenCalledExactlyOnceWith("admin-1", "security_incident.block_client", "security_incidents", "inc-1", expect.objectContaining({ client: "#a3f9" }));
    expect(m.log.mock.calls[0][0]).toMatchObject({ type: "security_block_added" });
    const written = JSON.stringify([m.audit.mock.calls, m.log.mock.calls]);
    expect(written).not.toContain("203.0.113.9");
    expect(written).not.toContain(hashIp("203.0.113.9")!);
  });

  it("does nothing for someone who is not an administrator", async () => {
    m.requireAdmin.mockRejectedValue(new Error("403"));
    await expect(blockClient(REF, 7, "1h")).rejects.toThrow("403");
    await expect(unblockClient(BLOCK)).rejects.toThrow("403");
    expect(m.addBlock).not.toHaveBeenCalled();
    expect(m.removeBlock).not.toHaveBeenCalled();
  });

  it.each([
    ["a duration off the list", REF, 7, "30d"],
    ["a client id that is not one", REF, Number.NaN, "1h"],
    ["an unknown incident", "SEC-0", 7, "1h"],
  ])("refuses %s", async (_n, ref, id, duration) => {
    expect((await blockClient(ref, id, duration as "1h")).success).toBe(false);
    expect(m.addBlock).not.toHaveBeenCalled();
  });

  it("refuses while blocking is switched off", async () => {
    vi.stubEnv("SECURITY_BLOCKING_ENABLED", "false");
    expect((await blockClient(REF, 7, "1h")).success).toBe(false);
    expect(m.addBlock).not.toHaveBeenCalled();
  });

  it("a refused block writes no audit row and no event", async () => {
    m.addBlock.mockResolvedValue({ ok: false, error: "Already blocked." });
    expect(await blockClient(REF, 7, "1h")).toEqual({ success: false, error: "Already blocked." });
    expect(m.audit).not.toHaveBeenCalled();
    expect(m.log).not.toHaveBeenCalled();
  });
});

describe("unblockClient", () => {
  it("is audited on the incident the block came from", async () => {
    expect(await unblockClient(BLOCK)).toEqual({ success: true });
    expect(m.audit).toHaveBeenCalledExactlyOnceWith("admin-1", "security_incident.unblock_client", "security_incidents", "inc-1", { blockId: BLOCK, client: "#a3f9" });
    expect(m.log.mock.calls[0][0]).toMatchObject({ type: "security_block_removed" });
  });

  it("still works while blocking is switched off, and refuses a malformed id", async () => {
    vi.stubEnv("SECURITY_BLOCKING_ENABLED", "false");
    expect((await unblockClient(BLOCK)).success).toBe(true);
    expect((await unblockClient("x")).success).toBe(false);
  });
});
