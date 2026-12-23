import { beforeEach, describe, expect, it, vi } from "vitest";

/** savePublicationTables(): checked before it writes, and never left empty by a failure. */

const calls: string[] = [];
let fail: "insert" | "delete" | null = null;
const guard = vi.fn();

function from(table: string) {
  if (table === "publications") {
    return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { slug: "a" }, error: null }) }) }) };
  }
  return {
    select: () => ({ eq: async () => ({ data: [{ id: "old" }], error: null }) }),
    insert: (rows: { sort_order: number }[]) => ({
      select: async () => {
        calls.push(`insert ${rows.map((r) => r.sort_order).join(",")}`);
        return fail === "insert" ? { data: null, error: { message: "no" } } : { data: rows.map((_, i) => ({ id: `new${i}` })), error: null };
      },
    }),
    delete: () => ({
      in: async (_: string, ids: string[]) => {
        calls.push(`delete ${ids.join(",")}`);
        return { error: fail === "delete" && ids[0] === "old" ? { message: "no" } : null };
      },
    }),
  };
}

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/requireAdmin", () => ({ requirePermission: (...a: unknown[]) => guard(...a) }));
vi.mock("@/app/actions/audit", () => ({ logAdminAction: vi.fn(async () => void calls.push("audit")) }));
vi.mock("@/lib/cache/revalidate", () => ({
  revalidateLocalizedPath: vi.fn(),
  revalidatePublication: vi.fn(() => void calls.push("revalidate")),
  revalidateAuthorProfile: vi.fn(),
}));

import { savePublicationTables } from "@/app/actions/publications";

const table = { header: ["a"], rows: [["1"]] };

beforeEach(() => {
  calls.length = 0;
  fail = null;
  guard.mockReset().mockResolvedValue({ supabase: { from }, userId: "u" });
});

describe("savePublicationTables", () => {
  it("asks for the publications write permission, and writes nothing without it", async () => {
    guard.mockRejectedValue(new Error("Forbidden"));
    expect(await savePublicationTables("p", [table])).toEqual({ success: false, error: "Forbidden" });
    expect(guard).toHaveBeenCalledWith("publications", "write");
    expect(calls).toEqual([]);
  });

  it("one bad table refuses the whole save before anything is written", async () => {
    expect(await savePublicationTables("p", [table, { header: ["a"], rows: [] }])).toEqual({ success: false, problem: "empty", index: 1 });
    expect(calls).toEqual([]);
  });

  it("stores the new tables before removing the old ones", async () => {
    expect(await savePublicationTables("p", [table, table])).toEqual({ success: true });
    expect(calls.slice(0, 3)).toEqual(["insert 0,1", "delete old", "audit"]);
    expect(calls).toContain("revalidate");
  });

  it("a failed insert leaves the saved tables alone", async () => {
    fail = "insert";
    expect(await savePublicationTables("p", [table])).toMatchObject({ success: false });
    expect(calls).toEqual(["insert 0"]);
  });

  it("a failed delete takes the new ones back out", async () => {
    fail = "delete";
    expect(await savePublicationTables("p", [table])).toMatchObject({ success: false });
    expect(calls).toEqual(["insert 0", "delete old", "delete new0"]);
  });

  it("an empty list removes every table", async () => {
    expect(await savePublicationTables("p", [])).toEqual({ success: true });
    expect(calls[0]).toBe("delete old");
  });
});
