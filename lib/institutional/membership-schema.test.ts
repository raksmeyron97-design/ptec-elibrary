import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Phase 1b of Institutional Book Access: the membership table (0179).
 *
 * The migration is schema only; Phase 2 (identity-boundary.test.ts) reads it
 * and lets a reader create their own `pending` row. These pin the properties
 * the later phases rely on, so a "small" edit to the migration cannot quietly
 * remove one: service-role only, no backfill, self-approval impossible, an
 * active student always expires, and `expired` is derived rather than stored.
 */

const raw = readFileSync(join(process.cwd(), "supabase/migrations/0179_institutional_memberships.sql"), "utf8");
const sql = raw.replace(/--.*$/gm, "").replace(/\s+/g, " ").toLowerCase();

describe("0179 institutional_memberships", () => {
  it("is service-role only: RLS on, every privilege revoked, and no policy at all", () => {
    expect(sql).toContain("alter table public.institutional_memberships enable row level security;");
    expect(sql).toContain("revoke all on table public.institutional_memberships from public, anon, authenticated;");
    expect(sql).not.toMatch(/create policy/);
    expect(sql).not.toMatch(/grant [^;]* on (table )?public\.institutional_memberships/);
  });

  it("writes no rows (schema only, no backfill)", () => {
    expect(sql).not.toMatch(/\binsert into\b/);
    expect(sql).not.toMatch(/\bupdate public\.institutional_memberships\b/);
  });

  it("one membership per user and per Google identity", () => {
    expect(sql).toContain("user_id uuid primary key references public.profiles (id) on delete cascade");
    expect(sql).toMatch(/google_sub text not null unique/);
  });

  it("nobody can decide their own membership", () => {
    expect(sql).toContain("check (decided_by is null or decided_by <> user_id)");
  });

  it("an active membership was decided, and an active student always expires", () => {
    expect(sql).toContain("check (status <> 'active' or (membership_type is not null and decided_at is not null))");
    expect(sql).toContain("check (status <> 'active' or membership_type <> 'student' or valid_until is not null)");
  });

  // Expiry is derived from valid_until on every read; a stored 'expired'
  // status could disagree with the clock.
  it("has no stored 'expired' status, and no column default for the term", () => {
    const statusCheck = sql.match(/status text not null default 'pending' check \(status in \(([^)]*)\)\)/);
    expect(statusCheck, "status check not found").not.toBeNull();
    expect(statusCheck![1]).toBe("'pending', 'active', 'suspended', 'rejected'");
    expect(sql).not.toMatch(/valid_until timestamptz (not null )?default/);
  });

  it("only knows the membership sources the plan names", () => {
    expect(sql).toContain("check (source in ('manual', 'koha', 'roster_import', 'workspace_group'))");
  });

  it("stores the identity observation the 180-day re-verification needs", () => {
    expect(sql).toContain("identity_verified_at timestamptz not null");
  });
});
