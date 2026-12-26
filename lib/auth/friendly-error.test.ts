import { describe, expect, it } from "vitest";
import { classifyAuthError } from "./friendly-error";

describe("classifyAuthError", () => {
  it("recognises an existing account", () => {
    expect(classifyAuthError("User already registered")).toBe("errUserExists");
  });

  it("recognises the reserved-domain DB trigger error (migration 0068)", () => {
    expect(classifyAuthError("Signup with a reserved admin domain is not permitted.")).toBe("errReservedDomain");
  });

  // Messages copied from GoTrue v2.195.0, the version production runs.
  it.each([
    ["Database error saving new user", "errAccountNotSaved"],
    ["Error sending confirmation email", "errEmailSend"],
    ["captcha protection: request disallowed (no captcha_token found)", "errCaptchaFailed"],
    ["Password is known to be weak and easy to guess, please choose a different one.", "errPasswordCommon"],
    ["For security purposes, you can only request this after 17 seconds.", "errTooManyRequests"],
    ["email rate limit exceeded", "errTooManyRequests"],
    ["Signups not allowed for this instance", "errSignupsClosed"],
    ["Email address \"a@b.test\" is invalid", "errEmailInvalid"],
    ["Failed to fetch", "errNetwork"],
  ])("gives %j its own message", (message, key) => {
    expect(classifyAuthError(message)).toBe(key);
  });

  it("recognises a too-short password", () => {
    expect(classifyAuthError("Password should be at least 8 characters")).toBe("errPasswordLength");
  });

  it("recognises a password failing the letters/digits character-class check", () => {
    expect(
      classifyAuthError("Password should contain at least one character of each: abc…, 0123456789"),
    ).toBe("errPasswordWeak");
  });

  it("recognises an invalid email", () => {
    expect(classifyAuthError("Unable to validate email address: invalid email")).toBe("errEmailInvalid");
  });

  it("recognises rate limiting", () => {
    expect(classifyAuthError("Too many requests")).toBe("errTooManyRequests");
    expect(classifyAuthError("rate limit exceeded")).toBe("errTooManyRequests");
  });

  it("recognises a network failure", () => {
    expect(classifyAuthError("Network request failed")).toBe("errNetwork");
  });

  it("never leaks an unrecognised backend message — falls back to errDefault", () => {
    expect(classifyAuthError("relation \"profiles\" does not exist")).toBe("errDefault");
    expect(classifyAuthError("")).toBe("errDefault");
  });
});
