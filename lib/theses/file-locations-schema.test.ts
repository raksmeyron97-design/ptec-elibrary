import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Option B, step 1 (0181): thesis and publication file ADDRESSES get a home
 * only the service role can read, and the public side gets has_* flags.
 * Nothing is removed and no reader changes in this step.
 *
 * These pin the properties steps 2–4 rely on.
 */

const sql = readFileSync(join(process.cwd(), "supabase/migrations/0181_file_locations_step1.sql"), "utf8")
  .replace(/--.*$/gm, "")
  .replace(/\s+/g, " ")
  .toLowerCase();

describe("0181 locations tables", () => {
  it("are keyed by a real foreign key that cascades — no polymorphic cleanup", () => {
    expect(sql).toContain("research_report_id uuid primary key references public.research_reports (id) on delete cascade");
    expect(sql).toContain("publication_id uuid primary key references public.publications (id) on delete cascade");
  });

  it("carry exactly the address columns that move", () => {
    expect(sql).toMatch(/create table public\.research_report_locations \( [^;]*file_url text, supplementary_files jsonb, content_hash text,/);
    expect(sql).toMatch(/create table public\.publication_locations \( [^;]*pdf_url text,/);
  });

  it("are service-role only: RLS on, everything revoked, no policy, no grant", () => {
    for (const t of ["research_report_locations", "publication_locations"]) {
      expect(sql).toContain(`alter table public.${t} enable row level security;`);
      expect(sql).toContain(`revoke all on table public.${t} from public, anon, authenticated;`);
      expect(sql).not.toMatch(new RegExp(`grant [^;]* on (table )?public\\.${t}`));
    }
    expect(sql).not.toMatch(/create policy/);
  });
});

describe("0181 public flags", () => {
  it("are plain NOT NULL booleans — not generated, so step 4 can drop the address columns", () => {
    expect(sql).toContain("add column has_file boolean not null default false");
    expect(sql).toContain("add column has_supplementary boolean not null default false");
    expect(sql).toContain("add column has_pdf boolean not null default false");
    expect(sql).not.toMatch(/has_(file|supplementary|pdf) boolean generated/);
  });

  // jsonb_typeof(NULL) = 'array' is NULL (rejected by NOT NULL), and SQL does
  // not promise short-circuit AND, so a non-array would reach
  // jsonb_array_length and raise.
  it("compute has_supplementary with a CASE, never AND", () => {
    expect(sql).not.toMatch(/jsonb_typeof\([^)]*\) = 'array' and jsonb_array_length/);
    expect(sql).toMatch(/case when jsonb_typeof\(new\.supplementary_files\) = 'array' then jsonb_array_length\(new\.supplementary_files\) > 0 else false end/);
  });

  it("are volatile for content-version capture (derived, never content)", () => {
    expect(sql).toMatch(/volatile_cols constant text\[\] := array\[[^\]]*'has_file', 'has_supplementary', 'has_pdf'/);
    // …and the list still contains everything 0166 had.
    for (const c of ["view_count", "download_count", "rating", "embedding", "updated_at", "updated_by", "last_health_check", "featured_at", "featured_by", "featured_position", "issue_position"]) {
      expect(sql).toContain(`'${c}'`);
    }
  });
});

describe("0181 transition triggers and backfill", () => {
  it("syncs addresses through SECURITY DEFINER functions nobody can call directly", () => {
    for (const f of ["research_reports_sync_location", "publications_sync_location"]) {
      expect(sql).toMatch(new RegExp(`create function public\\.${f}\\(\\) returns trigger language plpgsql security definer set search_path = public`));
      expect(sql).toContain(`revoke execute on function public.${f}() from public, anon, authenticated;`);
    }
  });

  it("disables only the updated_at triggers for the backfill, and re-enables them", () => {
    expect(sql).toContain("alter table public.research_reports disable trigger research_reports_updated_at;");
    expect(sql).toContain("alter table public.publications disable trigger trg_publications_updated_at;");
    expect(sql).toContain("alter table public.research_reports enable trigger research_reports_updated_at;");
    expect(sql).toContain("alter table public.publications enable trigger trg_publications_updated_at;");
    expect(sql.match(/disable trigger/g)).toHaveLength(2);
    expect(sql.lastIndexOf("enable trigger")).toBeGreaterThan(sql.lastIndexOf("update public.publications set has_pdf"));
  });

  it("removes nothing from the parent tables (that is step 4)", () => {
    expect(sql).not.toMatch(/drop column/);
  });
});
