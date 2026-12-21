import { describe, it, expect } from "vitest";
import { fetchAllPages } from "./paginate";

/** A fake table of `total` rows behind a server that caps every response at `cap`. */
function table(total: number, cap = 1000) {
  const calls: [number, number][] = [];
  const fetchPage = async (from: number, to: number) => {
    calls.push([from, to]);
    const end = Math.min(to + 1, total, from + cap);
    return { data: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i), error: null };
  };
  return { fetchPage, calls };
}

describe("fetchAllPages", () => {
  it("reads past the server's 1,000-row cap (the 2026-12-20 storm: 1,380 rows)", async () => {
    const { fetchPage, calls } = table(1380);
    const res = await fetchAllPages(fetchPage, 20_000);
    expect(res.data).toHaveLength(1380);
    expect(res.data?.[1379]).toBe(1379);
    expect(res.truncated).toBe(false);
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it("stops at max and says so", async () => {
    const { fetchPage } = table(5000);
    const res = await fetchAllPages(fetchPage, 2500);
    expect(res.data).toHaveLength(2500);
    expect(res.truncated).toBe(true);
  });

  it("handles an empty table in one call", async () => {
    const { fetchPage, calls } = table(0);
    const res = await fetchAllPages(fetchPage, 20_000);
    expect(res.data).toEqual([]);
    expect(calls).toHaveLength(1);
  });

  it("returns the error, keeping rows already read", async () => {
    let n = 0;
    const res = await fetchAllPages(async (from, to) => {
      n++;
      if (n === 2) return { data: null, error: { code: "57014", message: "timeout" } };
      return { data: Array.from({ length: to - from + 1 }, (_, i) => from + i), error: null };
    }, 5000);
    expect(res.error?.code).toBe("57014");
    expect(res.data).toHaveLength(1000);
  });
});
