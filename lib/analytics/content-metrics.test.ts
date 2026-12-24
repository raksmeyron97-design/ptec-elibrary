// @vitest-environment node
//
// Migration 0193 is run for real, in an in-process Postgres (PGlite): the rule
// "one person counts once a day" lives in SQL, so reading the SQL is not a test
// of it.

import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { phnomPenhDate } from "./metric-days";
import { refreshContentMetrics } from "./refresh-metrics";
import { countryForLog, deviceClass, viewAudience } from "./view-audience";

vi.mock("server-only", () => ({}));

const MIGRATION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/0193_content_metrics.sql"),
  "utf8",
);

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [BOOK, BOOK2, BOOK3, THESIS, REMOVED] = [1, 2, 3, 4, 5].map(id);
const [ALICE, BOB, CARA, DAN] = [11, 12, 13, 14].map(id);

type Metric = {
  viewers: number; views: number; reader_opens: number; downloads: number;
  by_entry: Record<string, number>; by_country: Record<string, number>;
  by_device: Record<string, number>; by_locale: Record<string, number>;
};

describe("migration 0193, in a real Postgres", () => {
  let db: PGlite;

  const view = (o: Record<string, string | null>) => {
    const row: Record<string, string | null> = { content_type: "book", content_id: BOOK, ...o };
    const cols = Object.keys(row);
    return db.query(
      `insert into view_logs (${cols.join(",")}) values (${cols.map((_, i) => `$${i + 1}`).join(",")})`,
      Object.values(row),
    );
  };
  const day = async (content: string, date: string) =>
    (await db.query<Metric>(
      "select * from content_daily_metrics where content_id = $1 and date = $2", [content, date],
    )).rows[0];

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table view_logs (id uuid primary key default gen_random_uuid(), content_type text not null,
        content_id uuid not null, user_id uuid, viewed_at timestamptz not null default now(),
        session_hash text, locale text, entry_class text);
      create table reader_open_logs (id uuid primary key default gen_random_uuid(), content_type text not null,
        content_id uuid not null, user_id uuid, session_hash text, locale text,
        opened_at timestamptz not null default now());
      create table download_logs (id uuid primary key default gen_random_uuid(), user_id uuid, book_file_id uuid,
        downloaded_at timestamptz default now(), content_type text, content_id uuid, session_hash text);
      create table research_report_downloads (id uuid primary key default gen_random_uuid(),
        report_id uuid not null, user_id uuid, downloaded_at timestamptz not null default now());
      -- In the logs before the migration runs: its own backfill must pick this up.
      insert into view_logs (content_type, content_id, viewed_at) values
        ('book', '${REMOVED}', '2026-01-10T03:00:00Z');
    `);
    await db.exec(MIGRATION);
    await db.exec(MIGRATION); // must be safe to apply again
  }, 60_000);

  afterAll(() => db.close());

  it("backfills what was already logged", async () => {
    expect(await day(REMOVED, "2026-01-10")).toMatchObject({ viewers: 1, views: 1, by_country: {} });
  });

  it("counts one person once a day, by their first view, and keeps every view beside it", async () => {
    // 20:00Z on the 1st is 03:00 on the 2nd in Phnom Penh.
    await view({ user_id: ALICE, session_hash: "a", viewed_at: "2026-03-01T20:00:00Z", country: "KH", device: "phone", entry_class: "search", locale: "km" });
    await view({ user_id: ALICE, session_hash: "a2", viewed_at: "2026-03-02T02:00:00Z", country: "TH", device: "computer", entry_class: "direct", locale: "en" });
    await view({ session_hash: "b", viewed_at: "2026-03-02T03:00:00Z", country: "KH", device: "computer", entry_class: "direct", locale: "fr" });
    await view({ session_hash: "b", viewed_at: "2026-03-02T04:00:00Z", country: "KH" });
    await view({ session_hash: "c", viewed_at: "2026-03-02T05:00:00Z" });
    await view({ session_hash: "c", viewed_at: "2026-03-02T17:00:00Z" }); // the next day there
    await view({ content_type: "post", session_hash: "c", viewed_at: "2026-03-02T05:00:00Z" });
    await db.exec(`
      insert into reader_open_logs (content_type, content_id, session_hash, opened_at) values
        ('book', '${BOOK}', 'b', '2026-03-02T03:01:00Z'), ('book', '${BOOK}', 'b', '2026-03-02T03:09:00Z');
      insert into download_logs (content_type, content_id, user_id, downloaded_at) values
        ('book', '${BOOK}', '${ALICE}', '2026-03-02T03:00:00Z'), ('book', '${BOOK}', '${ALICE}', '2026-03-02T03:05:00Z'),
        ('book', '${BOOK}', '${BOB}', '2026-03-02T03:05:00Z');
      insert into research_report_downloads (report_id, user_id, downloaded_at) values
        ('${THESIS}', '${BOB}', '2026-03-02T03:05:00Z');
    `);
    await db.query("select refresh_content_daily_metrics('2026-03-01', '2026-03-03')");

    expect(await day(BOOK, "2026-03-01")).toBeUndefined();
    expect(await day(BOOK, "2026-03-02")).toMatchObject({
      viewers: 3, views: 5, reader_opens: 1, downloads: 2,
      by_country: { KH: 2 }, by_device: { phone: 1, computer: 1 },
      by_entry: { search: 1, direct: 1 }, by_locale: { km: 1 },
    });
    expect(await day(BOOK, "2026-03-03")).toMatchObject({ viewers: 1, views: 1 });
    // Downloaded without a recorded view: the day still exists.
    expect(await day(THESIS, "2026-03-02")).toMatchObject({ viewers: 0, downloads: 1 });
  });

  it("gives the same answer when run again, and leaves other days alone", async () => {
    const before = await day(BOOK, "2026-03-02");
    await db.query("select refresh_content_daily_metrics('2026-03-02', '2026-03-02')");
    expect({ ...(await day(BOOK, "2026-03-02")), refreshed_at: 0 }).toEqual({ ...before, refreshed_at: 0 });
    // Raw rows gone, day recomputed: the history stays.
    await db.query("delete from view_logs where content_id = $1", [REMOVED]);
    await db.query("select refresh_content_daily_metrics('2026-01-01', '2026-01-31')");
    expect(await day(REMOVED, "2026-01-10")).toMatchObject({ viewers: 1 });
  });

  it("pairs records only from three shared readers, and ignores whoever opens everything", async () => {
    await db.exec("delete from view_logs");
    for (const u of [ALICE, BOB, CARA]) {
      await view({ user_id: u });
      await view({ user_id: u });
      await view({ user_id: u, content_id: BOOK2 });
    }
    for (const u of [ALICE, BOB]) await view({ user_id: u, content_id: BOOK3 });
    await db.exec(`insert into view_logs (content_type, content_id, user_id)
      select 'book', c::uuid, '${DAN}'::uuid from unnest(array['${BOOK}', '${BOOK3}']) c
      union all select 'book', gen_random_uuid(), '${DAN}'::uuid from generate_series(1, 45)`);
    await db.query("select refresh_content_co_readers()");
    const { rows } = await db.query<{ content_id: string; other_id: string; readers: number }>(
      "select content_id, other_id, readers from content_co_readers order by content_id",
    );
    expect(rows).toEqual([
      { content_id: BOOK, other_id: BOOK2, readers: 3 },
      { content_id: BOOK2, other_id: BOOK, readers: 3 },
    ]);
    // A caller cannot ask for pairs small enough to point at someone.
    await db.query("select refresh_content_co_readers(180, 1)");
    expect((await db.query("select 1 from content_co_readers")).rows).toHaveLength(2);
  });

  it("refuses values that would say more than a country or a kind of device", async () => {
    await expect(view({ country: "Phnom Penh" })).rejects.toThrow(/view_logs_country_check/);
    await expect(view({ device: "iPhone 15" })).rejects.toThrow(/view_logs_device_check/);
  });

  it("is closed to browsers: no privilege on the tables or the functions", async () => {
    const { rows } = await db.query<{ ok: boolean }>(`
      select has_table_privilege(r, t, 'select') as ok
        from unnest(array['anon', 'authenticated']) r, unnest(array['content_daily_metrics', 'content_co_readers']) t
      union all
      select has_function_privilege(r, f, 'execute')
        from unnest(array['anon', 'authenticated']) r,
             unnest(array['refresh_content_daily_metrics(date,date)', 'refresh_content_co_readers(integer,integer)']) f`);
    expect(rows).toHaveLength(8);
    expect(rows.every((r) => r.ok === false)).toBe(true);
  });
});

describe("what a view may say about its reader", () => {
  it("keeps a country, and nothing that is not a place", () => {
    expect(countryForLog(" kh ")).toBe("KH");
    for (const v of ["XX", "T1", "", null, undefined, "Cambodia", "1.2.3.4"]) expect(countryForLog(v)).toBeNull();
  });

  it.each([
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148", "phone"],
    ["Mozilla/5.0 (Linux; Android 14; SM-A155F) Chrome/130.0 Mobile Safari/537.36", "phone"],
    ["Mozilla/5.0 (Linux; Android 14; SM-X210) Chrome/130.0 Safari/537.36", "tablet"],
    ["Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) Mobile/15E148", "tablet"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0", "computer"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "computer"],
    ["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0)", "computer"],
    ["something else", null],
    ["", null],
  ])("%s is %s", (ua, expected) => expect(deviceClass(ua)).toBe(expected));

  it("VIEW_AUDIENCE=off records neither", () => {
    const h = new Headers({ "cf-ipcountry": "KH", "user-agent": "Windows NT 10.0" });
    expect(viewAudience(h, {})).toEqual({ country: "KH", device: "computer" });
    expect(viewAudience(h, { VIEW_AUDIENCE: " OFF " })).toEqual({ country: null, device: null });
  });
});

describe("the nightly refresh", () => {
  it("asks for the last seven Phnom Penh days", async () => {
    // 20:00Z is already tomorrow in Phnom Penh — and it is when the job runs.
    const now = new Date("2026-12-24T20:00:00Z");
    expect(phnomPenhDate(now)).toBe("2026-12-25");
    const rpc = vi.fn().mockResolvedValue({ data: 5, error: null });
    expect(await refreshContentMetrics({ rpc } as never, now)).toEqual({
      refresh_content_daily_metrics: 5, refresh_content_co_readers: 5,
    });
    expect(rpc).toHaveBeenCalledWith("refresh_content_daily_metrics", { p_from: "2026-12-19", p_to: "2026-12-25" });
  });

  it("is quiet before the migration, and says so when it fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const missing = { rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "Could not find the function" } }) };
    expect(await refreshContentMetrics(missing as never)).toEqual({});
    expect(log).not.toHaveBeenCalled();
    const broken = { rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "timeout" } }) };
    expect(await refreshContentMetrics(broken as never)).toEqual({
      refresh_content_daily_metrics: "error", refresh_content_co_readers: "error",
    });
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });
});
