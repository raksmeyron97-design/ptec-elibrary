// @vitest-environment node
//
// Migration 0195 is run for real, in an in-process Postgres (PGlite), over the
// function of 0123 that it replaces.

import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const migration = (name: string) => readFileSync(path.resolve(__dirname, "../../supabase/migrations", name), "utf8");
const BEFORE = migration("0123_learning_paths_service_role_auth.sql");
const AFTER = migration("0195_learning_path_save_keeps_progress.sql");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [PATH, OTHER] = [1, 2].map(id);
const [GUIDE, WORKBOOK, NEW_BOOK] = [11, 12, 13].map(id);
const [ALICE, BOB] = [21, 22].map(id);
const DONE = "2026-10-01T08:00:00.000Z";

const book = (resource_id: string) => ({ resource_type: "book", resource_id });
const link = (external_url: string) => ({ resource_type: "external", external_url });
type Step = ReturnType<typeof book> | ReturnType<typeof link>;

describe("saving a learning path", () => {
  const db = new PGlite();

  const save = (pathId: string, modules: Step[][]) =>
    db.query("select replace_learning_path_curriculum($1, $2)", [pathId, JSON.stringify(modules.map((steps, i) => ({ title: `Module ${i + 1}`, steps })))]);
  const finish = (user: string, pathId: string, resource: string) =>
    db.query(
      `insert into learning_path_step_progress select $1, s.id, $4 from learning_path_steps s
       join learning_path_modules m on m.id = s.module_id
       where m.path_id = $2 and coalesce(s.resource_id::text, s.external_url) = $3 order by m.position, s.position limit 1`,
      [user, pathId, resource, DONE],
    );
  const finished = async (user: string) =>
    (await db.query<{ at: string; completed_at: Date }>(
      `select m.path_id || ' ' || m.position || '.' || s.position || ' ' || coalesce(s.resource_id::text, s.external_url) as at, p.completed_at
       from learning_path_step_progress p join learning_path_steps s on s.id = p.step_id
       join learning_path_modules m on m.id = s.module_id where p.user_id = $1 order by 1`, [user],
    )).rows;

  beforeEach(async () => {
    await db.exec(`
      drop schema if exists auth cascade; drop schema public cascade; create schema public; create schema auth;
      do $$ begin create role anon; create role authenticated; create role service_role;
        exception when duplicate_object then null; end $$;
      create function auth.role() returns text language sql as $$ select 'service_role' $$;
      create function is_librarian() returns boolean language sql as $$ select false $$;
      create table learning_path_modules (id uuid primary key default gen_random_uuid(), path_id uuid not null,
        title text not null, title_km text, description text, description_km text, position integer not null);
      create table learning_path_steps (id uuid primary key default gen_random_uuid(),
        module_id uuid not null references learning_path_modules on delete cascade, resource_type text not null,
        resource_id uuid, resource_title text, external_url text, instruction text, instruction_km text,
        est_minutes integer, is_required boolean, position integer not null);
      create table learning_path_step_progress (user_id uuid not null,
        step_id uuid not null references learning_path_steps on delete cascade,
        completed_at timestamptz not null default now(), primary key (user_id, step_id));
      ${BEFORE}
      begin; ${AFTER} commit;
    `);
    await save(PATH, [[book(GUIDE), book(WORKBOOK)], [link("https://example.com/a")]]);
    await save(OTHER, [[book(GUIDE)]]);
  });

  afterAll(() => db.close());

  it("keeps what learners finished, with its date, when steps move", async () => {
    await finish(ALICE, PATH, GUIDE);
    await finish(ALICE, PATH, "https://example.com/a");
    await finish(BOB, OTHER, GUIDE);
    await save(PATH, [[link("https://example.com/a")], [book(NEW_BOOK), book(WORKBOOK), book(GUIDE)]]);

    const alice = await finished(ALICE);
    expect(alice.map((row) => row.at)).toEqual([`${PATH} 0.0 https://example.com/a`, `${PATH} 1.2 ${GUIDE}`]);
    expect(alice.every((row) => row.completed_at.toISOString() === DONE)).toBe(true);
    expect((await finished(BOB)).map((row) => row.at)).toEqual([`${OTHER} 0.0 ${GUIDE}`]);
  });

  it("does not call a step finished once it holds another book", async () => {
    await finish(ALICE, PATH, GUIDE);
    await finish(ALICE, PATH, WORKBOOK);
    await save(PATH, [[book(NEW_BOOK), book(WORKBOOK)]]);
    expect((await finished(ALICE)).map((row) => row.at)).toEqual([`${PATH} 0.1 ${WORKBOOK}`]);
  });

  it("finishes only one of two steps that hold the same book", async () => {
    await save(PATH, [[book(GUIDE)], [book(GUIDE)]]);
    await finish(ALICE, PATH, GUIDE);
    await save(PATH, [[book(GUIDE)], [book(WORKBOOK), book(GUIDE)]]);
    expect((await finished(ALICE)).map((row) => row.at)).toEqual([`${PATH} 0.0 ${GUIDE}`]);
  });
});
