import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, sep } from "node:path";

/**
 * Option B, step 2a: no code reads a THESIS file address from research_reports.
 *
 * A thesis's file_url / supplementary_files / content_hash are storage
 * addresses Zima serves without credentials. Since 0181 they live in
 * research_report_locations (service role only); step 4 drops them from
 * research_reports. Public code asks has_file / has_supplementary instead;
 * server code that needs the address reads it through lib/files/locations.ts.
 *
 * Step 4 can only ship while this test passes — a reader still selecting
 * file_url from research_reports would fail with 42703 the moment the column
 * goes, and one reading `row.file_url` off a `select *` would silently see
 * every thesis as having no file.
 */

const ROOTS = ["app", "components", "lib"];
const SKIP = new Set(["node_modules", ".next", ".claude", "__snapshots__"]);
function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) yield* sourceFiles(full);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) yield full;
  }
}
const rel = (f: string) => f.split(sep).join("/");
/** Code only: comments that NAME a column are not reads. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const read = (f: string) => code(readFileSync(f, "utf8"));

const MOVING = /\b(file_url|supplementary_files|content_hash)\b/;

describe("the locations tables have one reader", () => {
  // storage.ts lists the table as one of the places a stored file can be
  // referenced from ("used by" in the storage browser) — it reads ids, and is
  // admin-only behind the storage permission.
  const ALLOWED = new Set(["lib/files/locations.ts", "app/actions/storage.ts"]);

  it("only lib/files/locations.ts (and the storage usage scan) names them", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        if (ALLOWED.has(rel(file))) continue;
        if (/\b(research_report_locations|publication_locations)\b/.test(read(file))) offenders.push(rel(file));
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("no research_reports read names an address column", () => {
  /** Resolve `.select(CONST)` to the constant's text in the same file. */
  function constText(src: string, name: string): string | null {
    const m = new RegExp(`(?:const|let)\\s+${name}\\b[^=]*=\\s*([\`"'])([\\s\\S]*?)\\1`).exec(src);
    return m ? m[2] : null;
  }

  it("selects and filters on research_reports never name file_url, supplementary_files or content_hash", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        const src = read(file);
        for (const m of src.matchAll(/from\(\s*["'`]research_reports["'`]\s*\)/g)) {
          // The chain this `.from()` starts, up to the end of its statement.
          const tail = src.slice(m.index! + m[0].length, m.index! + m[0].length + 900);
          const chain = tail.slice(0, (tail.search(/;\s*\n|\n\s*\n/) + 1) || tail.length);
          // Writers (step 3) may still write the columns; this is about reads.
          if (/\.(update|insert|upsert|delete)\(/.test(chain.slice(0, 40))) continue;
          const sel = /\.select\(\s*(?:([`"'])([\s\S]*?)\1|([A-Za-z_][\w.]*))/.exec(chain);
          const cols = sel ? (sel[2] ?? constText(src, sel[3].split(".")[0]) ?? "") : "";
          if (MOVING.test(cols)) offenders.push(`${rel(file)}: select ${cols.replace(/\s+/g, " ").slice(0, 80)}`);
          const filter = /\.(eq|neq|is|not|in|ilike|like|gt|lt|gte|lte)\(\s*["'`](file_url|supplementary_files|content_hash)["'`]/.exec(chain);
          if (filter) offenders.push(`${rel(file)}: filter ${filter[0]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  // Helpers that take the table and the column list as ARGUMENTS
  // (e.g. publishedRowsByIds(db, "research_reports", "…", ids) in
  // lib/authors/profile.ts) never write `.from("research_reports")`.
  it("a column list passed alongside the table name never names an address column", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        const src = read(file);
        for (const m of src.matchAll(/["'`]research_reports["'`]\s*,\s*([`"'])([\s\S]*?)\1/g)) {
          if (MOVING.test(m[2])) offenders.push(`${rel(file)}: ${m[2].replace(/\s+/g, " ").slice(0, 80)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("the thesis byte-serving routes read the address through the accessor", () => {
  for (const route of [
    "app/api/theses/[id]/file/route.ts",
    "app/api/theses/[id]/download/route.ts",
    "app/[locale]/(public)/theses/[slug]/fulltext.pdf/route.ts",
  ]) {
    it(route, () => {
      const src = read(join(process.cwd(), route));
      expect(src).toMatch(/getThesisLocation\(/);
      expect(src).not.toMatch(/\b(report|row)\.(file_url|content_hash|supplementary_files)\b/);
    });
  }
});

describe("thesis modules do not read an address field off a row", () => {
  const THESIS_MODULES = [
    /^lib\/theses\//,
    /^components\/ui\/theses\//,
    /^components\/admin\/theses\//,
    /^app\/\[locale\]\/\(public\)\/theses\//,
    /^app\/api\/theses\//,
    /^app\/\(admin\)\/admin\/\(protected\)\/theses\//,
    /^lib\/admin\/theses\.ts$/,
    /^lib\/authors\/profile\.ts$/,
  ];
  // The admin form is a WRITER: it sends file_url / supplementary_files /
  // content_hash on save, and the save action writes them to
  // research_report_locations (step 3).
  const WRITERS = new Set(["components/admin/theses/form/ThesisForm.tsx"]);

  it("reads has_file / has_supplementary, never .file_url / .supplementary_files / .content_hash", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        const r = rel(file);
        if (!THESIS_MODULES.some((p) => p.test(r)) || WRITERS.has(r)) continue;
        const src = read(file);
        for (const m of src.matchAll(/\.(file_url|supplementary_files|content_hash)\b/g)) {
          const line = src.slice(0, m.index).split("\n").length;
          offenders.push(`${r}:${line} ${m[0]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

// ── Step 2b: a publication's hosted-PDF address (publications.pdf_url) ──────

describe("no publications read names pdf_url", () => {
  function constText(src: string, name: string): string | null {
    const m = new RegExp(`(?:const|let)\\s+${name}\\b[^=]*=\\s*([\`"'])([\\s\\S]*?)\\1`).exec(src);
    return m ? m[2] : null;
  }

  it("selects and filters on publications / publications_with_stats never name pdf_url", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        const src = read(file);
        for (const m of src.matchAll(/from\(\s*["'`]publications(?:_with_stats)?["'`]\s*\)/g)) {
          const tail = src.slice(m.index! + m[0].length, m.index! + m[0].length + 900);
          const chain = tail.slice(0, (tail.search(/;\s*\n|\n\s*\n/) + 1) || tail.length);
          if (/\.(update|insert|upsert|delete)\(/.test(chain.slice(0, 40))) continue;
          const sel = /\.select\(\s*(?:([`"'])([\s\S]*?)\1|([A-Za-z_][\w.]*))/.exec(chain);
          const cols = sel ? (sel[2] ?? constText(src, sel[3].split(".")[0]) ?? "") : "";
          if (/\bpdf_url\b/.test(cols)) offenders.push(`${rel(file)}: select ${cols.replace(/\s+/g, " ").slice(0, 80)}`);
          const filter = /\.(eq|neq|is|not|in|ilike|like)\(\s*["'`]pdf_url["'`]/.exec(chain);
          if (filter) offenders.push(`${rel(file)}: filter ${filter[0]}`);
        }
        for (const m of src.matchAll(/["'`]publications["'`]\s*,\s*([`"'])([\s\S]*?)\1/g)) {
          if (/\bpdf_url\b/.test(m[2])) offenders.push(`${rel(file)}: helper list ${m[2].replace(/\s+/g, " ").slice(0, 80)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("the publication byte-serving routes read the address through the accessor", () => {
  for (const route of [
    "app/api/publications/[slug]/file/route.ts",
    "app/[locale]/(public)/journals/articles/[slug]/fulltext.pdf/route.ts",
  ]) {
    it(route, () => {
      const src = read(join(process.cwd(), route));
      expect(src).toMatch(/getPublicationPdfUrl\(/);
      expect(src).not.toMatch(/\b(pub|publication|row)\.pdf_url\b/);
    });
  }
});

describe("public publication code does not read .pdf_url", () => {
  const PUBLIC_MODULES = [
    /^lib\/publications\//,
    /^lib\/journals\//,
    /^components\/ui\/publications\//,
    /^app\/\[locale\]\/\(public\)\/journals\//,
    /^app\/api\/publications\//,
    /^lib\/search\//,
    /^lib\/authors\//,
    /^lib\/metadata-exports\//,
    /^lib\/oai\//,
    /^lib\/ai\//,
  ];

  it("asks has_pdf; the address is only for the admin editor and the writers", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) {
        const r = rel(file);
        if (!PUBLIC_MODULES.some((p) => p.test(r))) continue;
        const src = read(file);
        for (const m of src.matchAll(/\.pdf_url\b/g)) {
          offenders.push(`${r}:${src.slice(0, m.index).split("\n").length}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

// ── Step 3: writers move to the locations tables ────────────────────────────
//
// Nothing writes an address to research_reports or publications any more; the
// parent columns are stale from here on and step 4 drops them. A writer that
// still sent one would fail with 42703 the moment they go — or, worse, before
// that, store an address that no reader looks at.

function allowList(src: string, name: string): string[] {
  const m = new RegExp(`const\\s+${name}\\s*=\\s*\\[([\\s\\S]*?)\\]`).exec(src);
  if (!m) throw new Error(`${name} not found`);
  return [...m[1].matchAll(/["'`](\w+)["'`]/g)].map((x) => x[1]);
}

describe("the save allow-lists carry no address column", () => {
  it("THESIS_FIELDS names none of file_url / supplementary_files / content_hash", () => {
    const fields = allowList(read(join(process.cwd(), "app/actions/theses.ts")), "THESIS_FIELDS");
    expect(fields.length).toBeGreaterThan(10);
    expect(fields.filter((f) => MOVING.test(f))).toEqual([]);
  });

  it("PUBLICATION_FIELDS does not name pdf_url", () => {
    const fields = allowList(read(join(process.cwd(), "app/actions/publications.ts")), "PUBLICATION_FIELDS");
    expect(fields.length).toBeGreaterThan(10);
    expect(fields).not.toContain("pdf_url");
  });

  it("negative control: the extractor sees an address key when one is listed", () => {
    const src = `const THESIS_FIELDS = [\n  "title", "file_url",\n] as const;`;
    expect(allowList(src, "THESIS_FIELDS").filter((f) => MOVING.test(f))).toEqual(["file_url"]);
  });
});

describe("no write to a parent table names an address key", () => {
  const WRITE = /from\(\s*["'`](research_reports|publications)["'`]\s*\)\s*\.(insert|update|upsert)\(/g;
  function offendersIn(src: string, file: string): string[] {
    const out: string[] = [];
    for (const m of src.matchAll(WRITE)) {
      const body = src.slice(m.index! + m[0].length, m.index! + m[0].length + 800);
      const end = body.search(/;\s*\n/);
      const chain = end >= 0 ? body.slice(0, end) : body;
      const keys = m[1] === "publications" ? /\bpdf_url\s*:/ : /\b(file_url|supplementary_files|content_hash)\s*:/;
      if (keys.test(chain)) out.push(`${file}: ${m[1]}.${m[2]}`);
    }
    return out;
  }

  it("app/, components/ and lib/ write addresses only through lib/files/locations.ts", () => {
    const offenders: string[] = [];
    for (const root of ROOTS) {
      for (const file of sourceFiles(root)) offenders.push(...offendersIn(read(file), rel(file)));
    }
    expect(offenders).toEqual([]);
  });

  it("negative control: a literal address key in an update is caught", () => {
    const src = `await db.from("research_reports").update({ title, file_url: url }).eq("id", id);\n`;
    expect(offendersIn(src, "x.ts")).toEqual(["x.ts: research_reports.update"]);
    const pub = `await db.from("publications").insert([{ title, pdf_url: u }]);\n`;
    expect(offendersIn(pub, "y.ts")).toEqual(["y.ts: publications.insert"]);
  });

  /** The body of one exported function, up to the next top-level export. */
  function fnBody(src: string, name: string): string {
    const start = src.search(new RegExp(`export\\s+async\\s+function\\s+${name}\\b`));
    if (start < 0) throw new Error(`${name} not found`);
    const next = src.slice(start + 1).search(/\nexport\s/);
    return next < 0 ? src.slice(start) : src.slice(start, start + 1 + next);
  }

  it("every thesis and publication save action writes the address through the accessor", () => {
    const theses = read(join(process.cwd(), "app/actions/theses.ts"));
    expect(theses).toMatch(/setThesisLocation\(/);
    for (const fn of ["createThesis", "updateThesis"]) {
      expect(fnBody(theses, fn), fn).toMatch(/writeThesisLocation\(|setThesisLocation\(/);
    }
    const pubs = read(join(process.cwd(), "app/actions/publications.ts"));
    for (const fn of ["createPublication", "updatePublication"]) {
      expect(fnBody(pubs, fn), fn).toMatch(/setPublicationPdfUrl\(/);
    }
  });
});

describe("the journal workspace RPC writes the PDF address to publication_locations", () => {
  const dir = join(process.cwd(), "supabase/migrations");
  const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
  const latest = [...files].reverse().find((f) =>
    /create\s+(or\s+replace\s+)?function\s+public\.save_publication_atomic\b/i.test(readFileSync(join(dir, f), "utf8")),
  );

  it("its latest definition never writes publications.pdf_url and upserts the locations row", () => {
    expect(latest).toBeDefined();
    const sql = readFileSync(join(dir, latest!), "utf8");
    const fn = sql.slice(sql.search(/function\s+public\.save_publication_atomic\b/i));
    const insert = /insert\s+into\s+public\.publications\s*\(([\s\S]*?)\)/i.exec(fn);
    expect(insert?.[1]).toBeDefined();
    expect(insert![1]).not.toMatch(/\bpdf_url\b/);
    expect(fn).not.toMatch(/\bpdf_url\s*=\s*(?!\s|excluded\.)/i);
    expect(fn).toMatch(/insert\s+into\s+public\.publication_locations/i);
  });
});

describe("step 4: the address columns are gone from the parent tables and stay gone", () => {
  const dir = join(process.cwd(), "supabase/migrations");
  const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort();
  const STEP4 = "0185_file_locations_step4.sql";
  const ADDRESS: Record<string, string[]> = {
    research_reports: ["file_url", "supplementary_files", "content_hash"],
    publications: ["pdf_url"],
  };
  /** SQL statements, comments removed. Good enough for DDL: no `;` inside these. */
  const statements = (sql: string) =>
    sql.replace(/--.*$/gm, "").split(";").map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);

  /** Statements that put an address column (back) on a parent table. */
  function reintroductions(sql: string): string[] {
    const hits: string[] = [];
    for (const s of statements(sql)) {
      for (const [table, cols] of Object.entries(ADDRESS)) {
        const target = new RegExp(`^(alter table|create table)( if not exists)? (public\\.)?${table}\\b`, "i");
        if (!target.test(s)) continue;
        for (const col of cols) {
          const added = /^alter/i.test(s)
            ? new RegExp(`\\badd (column )?(if not exists )?${col}\\b`, "i")
            : new RegExp(`[(,] ?${col} `, "i");
          if (added.test(s)) hits.push(`${table}.${col}`);
        }
      }
    }
    return hits;
  }

  it("0185 drops all four columns and both sync triggers", () => {
    expect(files).toContain(STEP4);
    const sql = statements(readFileSync(join(dir, STEP4), "utf8")).join(";\n");
    for (const [table, cols] of Object.entries(ADDRESS)) {
      for (const col of cols) {
        expect(sql, `${table}.${col}`).toMatch(new RegExp(`alter table public\\.${table}[^;]*drop column ${col}\\b`, "i"));
      }
    }
    expect(sql).toMatch(/drop trigger if exists research_reports_sync_location/i);
    expect(sql).toMatch(/drop trigger if exists publications_sync_location/i);
    // It refuses to drop an address that exists only on a parent row.
    expect(sql).toMatch(/raise exception/i);
  });

  it("no later migration adds one of them back", () => {
    const later = files.filter((f) => f > STEP4);
    const offenders = later.flatMap((f) => reintroductions(readFileSync(join(dir, f), "utf8")).map((h) => `${f}: ${h}`));
    expect(offenders).toEqual([]);
  });

  it("negative control: re-adding a column is caught, other columns are not", () => {
    expect(reintroductions("alter table public.research_reports add column if not exists file_url text;")).toEqual([
      "research_reports.file_url",
    ]);
    expect(reintroductions("ALTER TABLE publications ADD pdf_url text;")).toEqual(["publications.pdf_url"]);
    expect(reintroductions("alter table public.research_reports add column has_file boolean;")).toEqual([]);
    expect(reintroductions("alter table public.book_files add column file_url text;")).toEqual([]);
  });

  it("the seed writes addresses to the locations tables, never the parent rows", () => {
    const seed = readFileSync(join(process.cwd(), "supabase/seed.sql"), "utf8");
    const parentWrites = statements(seed).filter((s) =>
      /^(insert into|update) (public\.)?(research_reports|publications)\b/i.test(s) &&
      /\b(file_url|supplementary_files|content_hash|pdf_url)\b/i.test(s),
    );
    expect(parentWrites).toEqual([]);
    expect(seed).toMatch(/insert into public\.research_report_locations/i);
    expect(seed).toMatch(/insert into public\.publication_locations/i);
  });

  it("restoring a content version never writes an address or a derived flag back", () => {
    const src = readFileSync(join(process.cwd(), "app/actions/content-versions.ts"), "utf8");
    const excluded = /const RESTORE_EXCLUDED = new Set\(\[([\s\S]*?)\]\)/.exec(src)?.[1] ?? "";
    for (const key of ["file_url", "supplementary_files", "content_hash", "pdf_url", "has_file", "has_supplementary", "has_pdf"]) {
      expect(excluded, key).toMatch(new RegExp(`"${key}"`));
    }
  });
});
