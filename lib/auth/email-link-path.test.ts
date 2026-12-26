import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

/**
 * GoTrue builds an emailed link by RESOLVING the URL path against
 * API_EXTERNAL_URL, so a path starting with "/" replaces "/auth/v1" instead of
 * being added to it. "/verify" therefore produced links Kong answers with 404,
 * and nobody could confirm an account or reset a password by email.
 */
describe("emailed auth links reach GoTrue through Kong", () => {
  const paths = [...read("infra/supabase/docker-compose.yml").matchAll(/GOTRUE_MAILER_URLPATHS_(\w+): (\S+)/g)];

  it("finds every email link setting", () => {
    expect(paths.map((m) => m[1]).sort()).toEqual(["CONFIRMATION", "EMAIL_CHANGE", "INVITE", "RECOVERY"]);
  });

  it.each(paths.map((m) => [m[1], m[2]]))("%s resolves to a path Kong serves openly", (_name, path) => {
    const link = new URL(path, "https://supabase.example/auth/v1");
    expect(read("infra/supabase/kong/kong.yml")).toContain(`paths: [${link.pathname}]`);
  });
});
