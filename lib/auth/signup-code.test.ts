import { describe, expect, it } from "vitest";
import { classifyCodeError, normalizeSignupCode, SIGNUP_CODE_TTL_MS } from "./signup-code";

describe("normalizeSignupCode", () => {
  it.each([
    ["123456", "123456"],
    [" 123 456\n", "123456"],
    ["123-456", "123456"],
    ["១២៣៤៥៦", "123456"],
    ["\u200b១២៣ 456", "123456"],
    ["１２３４５６", "123456"],
    ["1234567", "123456"],
    ["abc", ""],
  ])("%j → %j", (raw, expected) => expect(normalizeSignupCode(raw)).toBe(expected));
});

describe("classifyCodeError", () => {
  const refused = { message: "Token has expired or is invalid", code: "otp_expired", status: 403 };
  it("says expired only when the send time is known and old enough", () => {
    expect(classifyCodeError(refused, 0, SIGNUP_CODE_TTL_MS)).toBe("errCodeExpired");
    expect(classifyCodeError(refused, 0, SIGNUP_CODE_TTL_MS - 1)).toBe("errCodeInvalid");
    expect(classifyCodeError(refused, null, SIGNUP_CODE_TTL_MS * 9)).toBe("errCodeInvalid");
  });
  it("names the gateway's limit and a lost connection", () => {
    expect(classifyCodeError({ message: "API rate limit exceeded", status: 429 }, 0, 0)).toBe("errCodeTooMany");
    expect(classifyCodeError({ message: "Failed to fetch", status: 0 }, 0, 0)).toBe("errNetwork");
  });
});
