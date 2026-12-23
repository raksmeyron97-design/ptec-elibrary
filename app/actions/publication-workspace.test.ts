import { describe, expect, it, vi } from "vitest";

const { rpc, stored } = vi.hoisted(() => ({ rpc: vi.fn(), stored: { content_revision: 5 } }));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), updateTag: vi.fn(), unstable_cache: (f: unknown) => f }));
vi.mock("@/lib/auth/requireAdmin", () => ({
  requirePermission: async () => ({
    userId: "u1",
    supabase: {
      rpc,
      from: () => {
        const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: stored, error: null }) };
        return q;
      },
    },
  }),
}));

import { savePublicationWorkspace } from "./publication-workspace";

const input = { publicationId: "p1", data: { title: "T", slug: "t" }, authorships: [], files: [] };

describe("savePublicationWorkspace", () => {
  it("refuses a stale page before the RPC, whose 40001 PostgREST would repeat without end", async () => {
    const res = await savePublicationWorkspace({ ...input, expectedRevision: 4 } as unknown as Parameters<typeof savePublicationWorkspace>[0]);
    expect(res).toMatchObject({ success: false, conflict: true });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("lets the current page through to the RPC", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "23505", message: "duplicate" } });
    await savePublicationWorkspace({ ...input, expectedRevision: 5 } as unknown as Parameters<typeof savePublicationWorkspace>[0]);
    expect(rpc).toHaveBeenCalledTimes(1);
  });
});
