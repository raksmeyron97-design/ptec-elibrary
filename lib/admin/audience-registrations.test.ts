import { beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for PostgREST that does the one thing that matters here: it never
// returns more than 1,000 rows, whatever the request asks for.
const CAP = 1_000;
const tables: Record<string, Record<string, unknown>[]> = {};

function query(table: string) {
  let rows = [...(tables[table] ?? [])];
  let from = 0;
  let to = CAP - 1;
  let head = false;
  const chain: Record<string, unknown> = {
    select: (_columns: string, options?: { head?: boolean }) => { head = options?.head ?? false; return chain; },
    gte: (column: string, value: string) => { rows = rows.filter((r) => String(r[column]) >= value); return chain; },
    lte: (column: string, value: string) => { rows = rows.filter((r) => String(r[column]) <= value); return chain; },
    in: () => { rows = []; return chain; },
    eq: () => chain,
    order: () => chain,
    limit: () => chain,
    range: (start: number, end: number) => { from = start; to = end; return chain; },
    then: (resolve: (v: unknown) => unknown) =>
      Promise.resolve({
        data: head ? null : rows.slice(from, Math.min(to + 1, from + CAP)),
        count: rows.length,
        error: null,
      }).then(resolve),
  };
  return chain;
}

vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => ({ from: query }) }));

import { getAudienceData } from "./intelligence";
import { parseDashboardFilters } from "./dashboard-shared";

const DAY = 86_400_000;
const accounts = (count: number, daysAgo: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `${daysAgo}-${i}`,
    created_at: new Date(Date.now() - daysAgo * DAY).toISOString(),
  }));

describe("new registrations on the Audience tab", () => {
  beforeEach(() => { for (const key of Object.keys(tables)) delete tables[key]; });

  it("counts every account when the two periods hold more than one response carries", async () => {
    tables.profiles = [...accounts(1_300, 45), ...accounts(420, 5)];
    const data = await getAudienceData(parseDashboardFilters({ range: "30d" }));
    expect(data.registrations.total).toBe(420);
    expect(data.registrations.series.reduce((sum, p) => sum + p.value, 0)).toBe(420);
    expect(data.totalUsers).toBe(1_720);
  });
});
