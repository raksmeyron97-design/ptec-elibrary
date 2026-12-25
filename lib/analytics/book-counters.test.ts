// @vitest-environment node
//
// Migration 0194 is run for real, in an in-process Postgres (PGlite), starting
// from the drift the live database had: both functions took `book_id`, so the
// app's calls by the name `row_id` found nothing and the counters stood still.

import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MIGRATION = readFileSync(
  path.resolve(__dirname, "../../supabase/migrations/0194_book_counters_live_again.sql"),
  "utf8",
);

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [READ, AHEAD, QUIET] = [1, 2, 3].map(id);
const [ALICE, BOB] = [11, 12].map(id);
const EDITED = "2026-01-01T00:00:00.000Z";

describe("migration 0194, on the drifted live functions", () => {
  let db: PGlite;

  const book = async (bookId: string) =>
    (await db.query<{ view_count: number; download_count: number; updated_at: Date; title: string }>(
      "select view_count, download_count, updated_at, title from books where id = $1", [bookId],
    )).rows[0];

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table books (id uuid primary key, title text, view_count integer default 0,
        download_count integer default 0, updated_at timestamptz not null default now());
      create table book_files (id uuid primary key default gen_random_uuid(), book_id uuid, download_count integer default 0);
      create table view_logs (content_type text, content_id uuid, user_id uuid, session_hash text, viewed_at timestamptz);
      create table download_logs (content_type text, content_id uuid, user_id uuid, downloaded_at timestamptz);
      create function set_updated_at() returns trigger language plpgsql as
        $$ begin new.updated_at = now(); return new; end; $$;
      create function increment_view_count(book_id uuid) returns void language sql as
        $$ update books set view_count = view_count + 1 where id = book_id; $$;
      create function increment_download_count(book_id uuid) returns void language sql security definer as
        $$ update public.books set download_count = download_count + 1 where id = book_id; $$;
      insert into books (id, title, view_count, download_count, updated_at) values
        ('${READ}', 'Read', 1, 0, '${EDITED}'), ('${AHEAD}', 'Ahead', 50, 9, '${EDITED}'),
        ('${QUIET}', 'Quiet', 0, 0, '${EDITED}');
      insert into book_files (book_id) values ('${READ}');
      create trigger books_set_updated_at before update on books for each row execute function set_updated_at();
      insert into view_logs values
        ('book', '${READ}', '${ALICE}', null, '2026-12-01T16:50Z'),
        ('book', '${READ}', '${ALICE}', null, '2026-12-01T17:10Z'),
        ('book', '${READ}', '${ALICE}', null, '2026-12-02T16:50Z'),
        ('book', '${READ}', null, 'guest-a', '2026-12-01T10:00Z'),
        ('book', '${READ}', null, null, '2026-12-01T11:00Z'),
        ('thesis', '${READ}', '${BOB}', null, '2026-12-01T11:00Z'),
        ('book', '${AHEAD}', '${BOB}', null, '2026-12-01T11:00Z'),
        ('book', '${id(99)}', '${BOB}', null, '2026-12-01T11:00Z');
      insert into download_logs values
        ('book', '${READ}', '${BOB}', '2026-12-01T10:00Z'),
        ('book', '${READ}', '${BOB}', '2026-12-01T12:00Z'),
        ('book', '${READ}', '${ALICE}', '2026-12-01T12:00Z');
    `);
    // One transaction, as infra/supabase/scripts/migrate.sh applies it.
    await db.exec(`begin; ${MIGRATION} commit;`);
  });

  afterAll(() => db.close());

  it("raises the counters to what the logs prove, one reader per rolling 24 hours", async () => {
    // Alice at 16:50, twenty minutes later (a repeat), and 24 hours on; one guest.
    expect(await book(READ)).toMatchObject({ view_count: 3, download_count: 2 });
    expect(await book(QUIET)).toMatchObject({ view_count: 0, download_count: 0 });
  });

  it("never lowers a counter that is already ahead of its log", async () => {
    expect(await book(AHEAD)).toMatchObject({ view_count: 50, download_count: 9 });
  });

  it("counts by the argument name the app sends", async () => {
    await db.query("select increment_view_count(row_id => $1)", [READ]);
    await db.query("select increment_download_count(row_id => $1)", [READ]);
    expect(await book(READ)).toMatchObject({ view_count: 4, download_count: 3 });
    const files = await db.query<{ download_count: number }>("select download_count from book_files");
    expect(files.rows[0].download_count).toBe(1);
  });

  it("does not call a counted view an edit, but still dates a real one", async () => {
    expect((await book(READ)).updated_at.toISOString()).toBe(EDITED);
    await db.query("update books set title = 'New title' where id = $1", [QUIET]);
    expect((await book(QUIET)).updated_at.toISOString()).not.toBe(EDITED);
  });

  it("lets only the service role raise a counter", async () => {
    for (const fn of ["increment_view_count(uuid)", "increment_download_count(uuid)"]) {
      const { rows } = await db.query<{ anon: boolean; member: boolean; service: boolean }>(
        `select has_function_privilege('anon', $1, 'execute') as anon,
                has_function_privilege('authenticated', $1, 'execute') as member,
                has_function_privilege('service_role', $1, 'execute') as service`, [fn],
      );
      expect(rows[0]).toEqual({ anon: false, member: false, service: true });
    }
  });

  it("changes nothing when it runs a second time", async () => {
    const before = await Promise.all([READ, AHEAD, QUIET].map(book));
    await db.exec(`begin; ${MIGRATION} commit;`);
    expect(await Promise.all([READ, AHEAD, QUIET].map(book))).toEqual(before);
  });
});
