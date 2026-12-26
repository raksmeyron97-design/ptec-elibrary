import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SIGNUP_CODE_LENGTH, SIGNUP_CODE_TTL_MS } from "./signup-code";

const read = (path: string) => readFileSync(path, "utf8");
const template = read("supabase/templates/confirmation.html");
const compose = read("infra/supabase/docker-compose.yml");
const kong = read("infra/supabase/kong/kong.yml");
const config = read("supabase/config.toml");

describe("the sign-up email matches the code screen", () => {
  it("carries the code and no link", () => {
    expect(template.match(/\{\{ \.Token \}\}/g)).toHaveLength(1);
    expect(template).not.toMatch(/ConfirmationURL|TokenHash|<a\s/);
  });

  it("has the length and lifetime the app and the email state", () => {
    expect(compose).toContain(`GOTRUE_MAILER_OTP_LENGTH: "${SIGNUP_CODE_LENGTH}"`);
    expect(compose).toContain(`\${MAILER_OTP_EXP:-${SIGNUP_CODE_TTL_MS / 1000}}`);
    expect(config).toMatch(new RegExp(`^otp_length = ${SIGNUP_CODE_LENGTH}$`, "m"));
    expect(config).toMatch(new RegExp(`^otp_expiry = ${SIGNUP_CODE_TTL_MS / 1000}$`, "m"));
    expect(template).toContain("1&nbsp;hour");
  });

  it("uses one subject locally and in production", () => {
    const subject = compose.match(/SUBJECTS_CONFIRMATION: "(.+)"/)![1];
    expect(config).toContain(`subject = "${subject}"`);
  });

  it("limits guesses at the gateway, with the plugin enabled", () => {
    const route = kong.slice(kong.indexOf("paths: [/auth/v1/verify]"), kong.indexOf("auth-v1-open-callback"));
    expect(route).toMatch(/name: rate-limiting[\s\S]*limit_by: ip/);
    expect(compose).toMatch(/KONG_PLUGINS: .*\brate-limiting\b/);
  });
});
