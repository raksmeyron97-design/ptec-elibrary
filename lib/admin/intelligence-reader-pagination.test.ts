import { describe, expect, it, vi } from "vitest";
import { fetchReaderOpenRows } from "./intelligence";
import { DashboardRowCeilingError, fetchAllRows } from "./dashboard";

const window = {
  start: new Date("2026-07-20T00:00:00.000Z"),
  end: new Date("2026-07-21T00:00:00.000Z"),
  prevStart: new Date("2026-07-19T00:00:00.000Z"),
  granularity: "day" as const,
  bucketKeys: ["2026-07-20"],
  keyOf: () => "2026-07-20",
  label: "test",
  vsLabel: "previous",
};

function clientFor(rows: unknown[], error: { message: string } | null = null) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "gte", "lte", "order"]) {
    chain[method] = vi.fn(() => chain);
  }
  chain.range = vi.fn((from: number, to: number) =>
    Promise.resolve({ data: error ? null : rows.slice(from, to + 1), error }),
  );
  return {
    client: { from: vi.fn(() => chain) },
    range: chain.range as ReturnType<typeof vi.fn>,
  };
}

describe("reader-open pagination correction", () => {
  it("reads beyond the former 5,000-row single-query cap in ordered pages", async () => {
    const rows = Array.from({ length: 5_250 }, (_, index) => ({
      content_type: "book",
      content_id: `book-${index % 3}`,
      user_id: `reader-${index}`,
      session_hash: null,
      locale: "en",
      opened_at: "2026-07-20T01:00:00.000Z",
    }));
    const { client, range } = clientFor(rows);
    const result = await fetchReaderOpenRows(client as never, window as never);
    expect(result).toHaveLength(5_250);
    // Page 0 alone, then a concurrent batch that runs one page past the end.
    expect(range).toHaveBeenCalledTimes(7);
    expect(range).toHaveBeenNthCalledWith(1, 0, 999);
    expect(range).toHaveBeenCalledWith(5_000, 5_999);
  });

  it("preserves the collecting state when the source is unavailable", async () => {
    const { client } = clientFor([], { message: "relation reader_open_logs does not exist" });
    await expect(fetchReaderOpenRows(client as never, window as never)).resolves.toBeNull();
  });
});

describe("fetchAllRows reads a whole window", () => {
  const pager = (total: number) => {
    const rows = Array.from({ length: total }, (_, index) => index);
    const page = vi.fn((from: number, to: number) =>
      Promise.resolve({ data: rows.slice(from, to + 1), error: null }),
    );
    return { rows, page };
  };

  it("keeps the NEWEST rows of a window past the old 20,000-row cut", async () => {
    // Production: 60 days of view_logs ordered oldest-first passed 20,000 raw
    // rows, and the last six days of the chart read as zero.
    const { rows, page } = pager(26_431);
    const result = await fetchAllRows<number>(page);
    expect(result).toEqual(rows);
    expect(result.at(-1)).toBe(26_430);
  });

  it("returns in one request when the window fits a page", async () => {
    const { page } = pager(12);
    await expect(fetchAllRows<number>(page)).resolves.toHaveLength(12);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it("reads an exact multiple of the page size without dropping the last page", async () => {
    const { page } = pager(3_000);
    await expect(fetchAllRows<number>(page)).resolves.toHaveLength(3_000);
  });

  it("refuses to return a partial window when the ceiling is reached", async () => {
    const { page } = pager(4_500);
    await expect(fetchAllRows<number>(page, 3_000)).rejects.toBeInstanceOf(DashboardRowCeilingError);
  });

  it("surfaces a failed page instead of a short window", async () => {
    const page = vi.fn((from: number) =>
      Promise.resolve(
        from === 2_000
          ? { data: null, error: { message: "timeout" } }
          : { data: Array.from({ length: 1_000 }, () => 0), error: null },
      ),
    );
    await expect(fetchAllRows<number>(page)).rejects.toThrow(/timeout/);
  });
});
