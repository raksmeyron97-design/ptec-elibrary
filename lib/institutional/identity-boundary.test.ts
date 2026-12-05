import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { institutionalAccessEnabled } from "./flag";

/**
 * Institutional Book Access, Phase 2 — the boundary, as a SOURCE SCAN like
 * the repo's other invariant tests. When one fails, the fix is almost always
 * in the file it names.
 */

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), "utf8");
/** Source without comments, so a rule explained in prose is not mistaken for code. */
const code = (p: string) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const LIB = "lib/institutional";
const libFiles = readdirSync(join(root, LIB)).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => `${LIB}/${f}`);
const PHASE2_FILES = [
  ...libFiles,
  "app/actions/institutional-membership.ts",
  "app/api/me/institutional-membership/route.ts",
  "components/ui/dashboard/InstitutionalMembership.tsx",
];

describe("identity comes from GoTrue's identities, never from what a user can edit", () => {
  it.each(PHASE2_FILES)("%s never reads user_metadata", (f) => {
    expect(code(f)).not.toMatch(/user_metadata|userMetadata|raw_user_meta_data/);
  });

  it.each(PHASE2_FILES)("%s never trusts profiles.email or a request body for identity", (f) => {
    const src = code(f);
    expect(src).not.toMatch(/from\(["']profiles["']\)/);
    expect(src).not.toMatch(/request\.json\(|formData\(/);
  });

  it("the time of the Google sign-in is read from verified claims, never from getSession()", () => {
    const src = code(`${LIB}/membership-server.ts`);
    expect(src).toMatch(/auth\.getClaims\(\)/);
    expect(src).not.toMatch(/getSession\(/);
  });

  it("membership is never cached across requests", () => {
    for (const f of PHASE2_FILES) expect(code(f), f).not.toMatch(/unstable_cache|"use cache"/);
  });
});

describe("what a reader can write", () => {
  const server = code(`${LIB}/membership-server.ts`);

  it("the only insert creates a PENDING, MANUAL row and writes no decision field", () => {
    const inserts = [...server.matchAll(/\.insert\(\{([\s\S]*?)\}\)/g)].map((m) => m[1]);
    const membership = inserts.filter((body) => /google_sub/.test(body));
    expect(membership).toHaveLength(1);
    const body = membership[0];
    expect(body).toMatch(/status:\s*"pending"/);
    expect(body).toMatch(/source:\s*"manual"/);
    for (const col of ["membership_type", "valid_from", "valid_until", "decided_by", "decided_at", "internal_note", "version"]) {
      expect(body, col).not.toMatch(new RegExp(`\\b${col}\\b`));
    }
  });

  it("the only update moves the identity observation — never status, type, validity or decision", () => {
    const updates = [...server.matchAll(/\.update\(\{([\s\S]*?)\}\)/g)].map((m) => m[1]);
    expect(updates).toHaveLength(1);
    const cols = [...updates[0].matchAll(/(\w+):/g)].map((m) => m[1]).sort();
    expect(cols).toEqual(["identity_verified_at", "institutional_email", "workspace_domain"]);
  });

  it("nothing in Phase 2 deletes, or writes through anything but the service role", () => {
    for (const f of PHASE2_FILES) expect(code(f), f).not.toMatch(/\.delete\(|\.upsert\(/);
    expect(server).toMatch(/createServiceClient\(\)\s*\.from\(TABLE\)/);
  });
});

describe("the reader surfaces", () => {
  it("the status route takes no id, answers only for the session, and is never cached", () => {
    const src = code("app/api/me/institutional-membership/route.ts");
    expect(src).toMatch(/export async function GET\(\)/);
    expect(src).toMatch(/getSessionUser\(\)/);
    expect(src).toMatch(/private, no-store/);
    expect(src).toMatch(/force-dynamic/);
    // The switch is checked before anything is read, and off is a 404.
    expect(src.indexOf("institutionalAccessEnabled()")).toBeLessThan(src.indexOf("getSessionUser()"));
    expect(src).toMatch(/status:\s*404/);
  });

  it("the request action takes only the type, and checks switch, session and rate limit before writing", () => {
    const src = code("app/actions/institutional-membership.ts");
    const sig = src.match(/export async function requestInstitutionalMembership\(([^)]*)\)/);
    expect(sig?.[1]).toBe("requestedType: string");
    const order = ["institutionalAccessEnabled()", "isMembershipType(requestedType)", "getSessionUser()", "rateLimit(", "requestMembershipFor("];
    const at = order.map((s) => src.indexOf(s));
    expect(at.every((i) => i >= 0), JSON.stringify(at)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("the panel sends nothing but the chosen type, and its hd is only a hint to Google", () => {
    const src = code("components/ui/dashboard/InstitutionalMembership.tsx");
    expect(src).toMatch(/requestInstitutionalMembership\(choice\)/);
    expect(src).not.toMatch(/requestInstitutionalMembership\([^)]*,/);
    expect(src).toMatch(/queryParams:\s*\{\s*hd:/);
  });

  it("the dashboard renders the panel only behind the switch", () => {
    expect(code("app/[locale]/(public)/dashboard/page.tsx")).toMatch(/institutionalAccessEnabled\(\)\s*&&\s*<InstitutionalMembership \/>/);
  });
});

describe("the sign-in callback", () => {
  const src = code("app/(auth)/auth/callback/route.ts");

  it("refreshes a member's identity only after an OAuth code exchange, behind the switch", () => {
    expect(src.match(/refreshMembershipIdentity\(/g)).toHaveLength(1);
    const exchange = src.indexOf("exchangeCodeForSession(code)");
    const refresh = src.indexOf("refreshMembershipIdentity(");
    expect(exchange).toBeGreaterThan(-1);
    expect(refresh).toBeGreaterThan(exchange);
    expect(src).toMatch(/institutionalAccessEnabled\(\)\)\s*await refreshMembershipIdentity\(supabase, newUser\)/);
  });

  it("leaves the existing sign-in flow intact", () => {
    expect(src).toMatch(/verifySignup\(\)/);
    expect(src).toMatch(/syncProviderProfile\(supabase, newUser\)/);
  });
});

describe("INSTITUTIONAL_ACCESS", () => {
  it("is off unless it says exactly `on` — in every environment", () => {
    expect(institutionalAccessEnabled({ flag: "on" })).toBe(true);
    expect(institutionalAccessEnabled({ flag: " ON " })).toBe(true);
    for (const v of [undefined, "", "off", "true", "1", "yes", "enabled"]) {
      expect(institutionalAccessEnabled({ flag: v }), String(v)).toBe(false);
    }
  });

  it("is documented in .env.example", () => {
    expect(read(".env.example")).toMatch(/^# INSTITUTIONAL_ACCESS=on$/m);
  });
});
