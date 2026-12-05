import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_PERMISSIONS } from "@/lib/permissions";
import { ACTION_POLICIES, canPerform, routePolicy, type AdminViewer } from "@/lib/admin/access-policy";
import type { AppRole } from "@/lib/types/roles";

/**
 * Institutional Book Access, Phase 3 — the admin decision boundary, as a
 * SOURCE SCAN like the repo's other invariant tests. When one fails, the fix
 * is almost always in the file it names.
 */

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");
/** Source without comments, so a rule explained in prose is not mistaken for code. */
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const ADMIN = "app/(admin)/admin/(protected)/memberships";
const SERVER = "lib/admin/memberships-server.ts";
const ACTIONS = `${ADMIN}/actions.ts`;
const PAGE = `${ADMIN}/page.tsx`;
const CLIENT = `${ADMIN}/_components/MembershipsClient.tsx`;
const MIGRATION = "supabase/migrations/0186_memberships_permission.sql";

const ROLES: AppRole[] = ["reader", "staff", "librarian", "admin", "super_admin"];
const as = (role: AppRole): AdminViewer => ({ role, isSuperAdmin: false, perms: DEFAULT_PERMISSIONS[role] });

describe("who may decide (owner decision Q-B)", () => {
  it("librarians, admins and super admins decide; staff and readers do not", () => {
    const deciders = ROLES.filter((r) => canPerform(as(r), "memberships.decide"));
    expect(deciders).toEqual(["librarian", "admin", "super_admin"]);
  });

  it("it is the `memberships` resource — not `users`, which a librarian does not hold", () => {
    expect(ACTION_POLICIES["memberships.decide"]).toEqual({ kind: "perm", resource: "memberships", level: "write" });
    expect(routePolicy("memberships.manage")?.requires).toEqual({ kind: "perm", resource: "memberships", level: "read" });
    expect(DEFAULT_PERMISSIONS.librarian.users).toBe("none");
  });

  it("the migration seeds exactly the code's defaults", () => {
    const sql = read(MIGRATION);
    const seeded = Object.fromEntries(
      [...sql.matchAll(/\('(\w+)',\s*'memberships',\s*'(\w+)'\)/g)].map((m) => [m[1], m[2]]),
    );
    expect(Object.keys(seeded).sort()).toEqual([...ROLES].sort());
    for (const role of ROLES) expect(seeded[role], role).toBe(DEFAULT_PERMISSIONS[role].memberships);
    // An administrator's own setting is never overwritten.
    expect(sql).toMatch(/on conflict \(role, resource\) do nothing/);
  });

  it("the migration touches role_permissions and nothing else", () => {
    const sql = read(MIGRATION).replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/\b(create|alter|drop|delete|update|grant|revoke)\b/i);
    expect([...sql.matchAll(/insert into\s+([\w.]+)/gi)].map((m) => m[1])).toEqual(["public.role_permissions"]);
  });
});

describe("what a decision may write", () => {
  const server = code(SERVER);

  it("the only write is one compare-and-set update that reports its rows", () => {
    expect(server.match(/\.update\(/g)).toHaveLength(1);
    expect(server).toMatch(/\.update\(\{ \.\.\.patch, version: expectedVersion \+ 1 \}\)\s*\.eq\("user_id", userId\)\s*\.eq\("version", expectedVersion\)\s*\.select\("version"\)/);
  });

  it("nothing here creates or removes a membership", () => {
    for (const f of [SERVER, ACTIONS, PAGE, CLIENT]) {
      expect(code(f), f).not.toMatch(/\.insert\(|\.delete\(|\.upsert\(/);
    }
  });

  it("the queue never reads google_sub — a key, not something a person decides by", () => {
    const cols = server.match(/const QUEUE_COLUMNS =\s*"([^"]+)"/)?.[1] ?? "";
    expect(cols).toContain("institutional_email");
    expect(cols).not.toContain("google_sub");
  });

  it("the reader's own view still never carries the staff note or the decider (Phase 2)", () => {
    const reader = code("lib/institutional/membership-server.ts");
    const cols = reader.match(/const ROW_COLUMNS = "([^"]+)"/)?.[1] ?? "";
    expect(cols).not.toMatch(/internal_note|decided_by/);
  });
});

describe("the action", () => {
  const src = code(ACTIONS);

  it("checks switch → registry → row → plan → write → audit, in that order", () => {
    const order = [
      "institutionalAccessEnabled()",
      'requireAction("memberships.decide")',
      "loadDecisionRow(",
      "planDecision(",
      "writeDecision(",
      "logAdminAction(",
    ];
    const at = order.map((s) => src.indexOf(s));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("refuses a page older than the row before planning", () => {
    expect(src.indexOf("read.row.version !== expectedVersion")).toBeLessThan(src.indexOf("planDecision("));
  });

  it("the actor is the session's, never a field of the request", () => {
    expect(src).toMatch(/userId: actorId \} = await requireAction/);
    expect(src).toMatch(/actorId,\s*now: new Date\(\)/);
  });
});

describe("the surfaces", () => {
  it("the page is a 404 while the switch is off, then guarded by its route policy", () => {
    const src = code(PAGE);
    expect(src).toMatch(/if \(!institutionalAccessEnabled\(\)\) notFound\(\);/);
    expect(src.indexOf("notFound()")).toBeLessThan(src.indexOf('requireRouteAccess("memberships.manage")'));
  });

  it("a failed read is never shown as an empty queue", () => {
    expect(code(PAGE)).toMatch(/if \(!queue\.ok\)/);
    expect(code(SERVER)).toMatch(/if \(scan\.truncated\) return \{ ok: false/);
  });

  it("the queue draws its controls from the planner's own table, behind the registry", () => {
    const src = code(CLIENT);
    expect(src).toMatch(/useCan\("memberships\.decide"\)/);
    expect(src).toMatch(/canDecide \? allowedActions\(/);
  });

  it("the sidebar entry and its badge exist only while the switch is on", () => {
    expect(code("components/admin/AdminSidebar.tsx")).toMatch(/institutionalAccess && reach\("memberships\.manage"\)/);
    expect(code("lib/admin/sidebar-badges.ts")).toMatch(/canMemberships = institutionalAccessEnabled\(\) && can\(perms, "memberships"\)/);
    expect(code("app/(admin)/admin/(protected)/layout.tsx")).toMatch(/institutionalAccess=\{institutionalAccessEnabled\(\)\}/);
  });
});
