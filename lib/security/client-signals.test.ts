import { describe, it, expect, afterEach } from "vitest";
import {
  classifyUserAgent,
  clientHandle,
  normalizeCountry,
  normalizeEvent,
  readUaFamily,
  UA_FAMILIES,
} from "./model";
import { requestSignals } from "./request-signals";
import { computeProfile, readProfile } from "./profile";
import { toRow } from "./sink";

/**
 * Plan 1.4 / 1.5: the client signals reduced at WRITE time. The rules under
 * test are privacy rules: the raw User-Agent never reaches a stored row, the
 * country is a validated two-character code or nothing, and the only part of
 * a client identity ever shown is four characters of a daily-rotating hash.
 */

afterEach(() => {
  delete process.env.SECURITY_CAPTURE_COUNTRY;
});

describe("User-Agent family classifier", () => {
  it.each([
    ["python-requests/2.31.0", "python-requests"],
    ["Python-urllib/3.11", "python-requests"],
    ["python-httpx/0.27.0", "python-requests"],
    ["aiohttp/3.9.1", "python-requests"],
    ["Scrapy/2.11.0 (+https://scrapy.org)", "python-requests"],
    ["curl/8.4.0", "curl"],
    ["Wget/1.21.4", "curl"],
    ["Go-http-client/1.1", "Go-http-client"],
    ["Go-http-client/2.0", "Go-http-client"],
    [
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36",
      "headless-chrome",
    ],
    ["Mozilla/5.0 puppeteer", "headless-chrome"],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "browser",
    ],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1", "browser"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 14.1; rv:121.0) Gecko/20100101 Firefox/121.0", "browser"],
    // A UA that merely CLAIMS to be Googlebot is not a verified crawler.
    ["Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "other"],
    ["SomethingCustom/1.0", "other"],
    ["", "unknown"],
    ["   ", "unknown"],
  ])("%s → %s", (ua, family) => {
    expect(classifyUserAgent(ua)).toBe(family);
  });

  it("null and undefined are unknown", () => {
    expect(classifyUserAgent(null)).toBe("unknown");
    expect(classifyUserAgent(undefined)).toBe("unknown");
  });

  it("the DNS-verified flag wins over whatever the string says", () => {
    expect(classifyUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)", true)).toBe("verified crawler");
    expect(classifyUserAgent("python-requests/2.0", true)).toBe("verified crawler");
  });

  it("every classifier output is on the closed list", () => {
    for (const ua of ["x", "curl/1", "Mozilla/5.0 Chrome/1", "Go-http-client/1.1", ""]) {
      expect(UA_FAMILIES).toContain(classifyUserAgent(ua));
    }
  });

  it("readUaFamily refuses anything not on the list", () => {
    expect(readUaFamily("browser")).toBe("browser");
    expect(readUaFamily("203.0.113.7")).toBe("unknown");
    expect(readUaFamily({})).toBe("unknown");
  });
});

describe("country code", () => {
  it.each([
    ["KH", "KH"],
    ["us", "US"],
    [" sg ", "SG"],
    ["XX", "XX"],
    ["T1", "T1"],
    ["", null],
    ["USA", null],
    ["1", null],
    ["203.0.113.7", null],
    [null, null],
  ])("%s → %s", (raw, expected) => {
    expect(normalizeCountry(raw as string | null)).toBe(expected);
  });
});

describe("client handle", () => {
  it("is # plus the first four characters of the hash", () => {
    expect(clientHandle("A3F9c0ffee112233")).toBe("#a3f9");
  });
  it("is null for an absent or non-hex hash — never a fallback to anything else", () => {
    expect(clientHandle(null)).toBeNull();
    expect(clientHandle("client-a")).toBeNull();
    expect(clientHandle("203.0.113.7")).toBeNull();
  });
});

describe("normalizeEvent reduces client signals at write time", () => {
  const RAW_UA = "python-requests/2.31.0 (contact: ops@example.com)";

  it("stores the family, not the User-Agent string", () => {
    const event = normalizeEvent({ type: "rate_limited", where: "/search", ip: "203.0.113.7", userAgent: RAW_UA });
    expect(event.metadata.uaFamily).toBe("python-requests");
    const row = toRow(event);
    const serialized = JSON.stringify(row);
    expect(serialized).not.toContain("python-requests/2.31.0");
    expect(serialized).not.toContain("ops@example.com");
    expect(serialized).not.toContain("203.0.113.7");
    expect(Object.keys(event)).not.toContain("userAgent");
  });

  it("adds the route shape", () => {
    const event = normalizeEvent({ type: "rate_limited", where: "/books/12345/read?x=1" });
    expect(event.metadata.route).toBe("/books/:n/read");
  });

  it("stores the country when capture is on (the default)", () => {
    const event = normalizeEvent({ type: "rate_limited", where: "/search", country: "kh" });
    expect(event.metadata.country).toBe("KH");
  });

  it("drops the country when SECURITY_CAPTURE_COUNTRY=false", () => {
    process.env.SECURITY_CAPTURE_COUNTRY = "false";
    const event = normalizeEvent({ type: "rate_limited", where: "/search", country: "KH" });
    expect(event.metadata.country).toBeUndefined();
  });

  it("drops a malformed country rather than storing it", () => {
    const event = normalizeEvent({ type: "rate_limited", where: "/search", country: "203.0.113.7" });
    expect(event.metadata.country).toBeUndefined();
  });

  it("a caller cannot smuggle values into the derived keys through metadata", () => {
    const event = normalizeEvent({
      type: "rate_limited",
      where: "/search",
      metadata: { uaFamily: "198.51.100.23", country: "198.51.100.23", route: "anything" },
    });
    expect(event.metadata.uaFamily).toBeUndefined();
    expect(event.metadata.country).toBeUndefined();
    expect(event.metadata.route).toBe("/search");
  });

  it("an event with no User-Agent supplied carries no family (callers that do not know)", () => {
    expect(normalizeEvent({ type: "rate_limited", where: "/search" }).metadata.uaFamily).toBeUndefined();
  });

  it("a verified crawler is labelled as one", () => {
    const event = normalizeEvent({
      type: "enumeration",
      where: "/nope",
      metadata: { crawler: "verified" },
      userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)",
    });
    expect(event.metadata.uaFamily).toBe("verified crawler");
  });
});

describe("requestSignals", () => {
  it("reads the two headers and nothing else", () => {
    const headers = new Headers({
      "user-agent": "curl/8.0",
      "cf-ipcountry": "SG",
      "cf-connecting-ip": "203.0.113.7",
      cookie: "sb-access-token=secret",
    });
    expect(requestSignals(headers)).toEqual({ userAgent: "curl/8.0", country: "SG" });
  });
  it("tolerates no headers", () => {
    expect(requestSignals(null)).toEqual({ userAgent: null, country: null });
  });
});

describe("readProfile re-validates what comes back out of jsonb", () => {
  it("round-trips a computed profile", () => {
    const profile = computeProfile(
      [
        { ipHash: "a3f9000000000000", count: 9, result: "blocked", occurredAt: 0, metadata: { uaFamily: "curl", country: "US" } },
        { ipHash: "b0010000000000000", count: 1, result: "blocked", occurredAt: 60_000, metadata: { uaFamily: "browser", country: "KH" } },
      ],
      { distributedThreshold: 50 },
    );
    expect(readProfile(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
  });

  it("drops every field that could carry an address or free text", () => {
    const tampered = {
      distinctClients: 3,
      topClientShare: 0.9,
      topClientHandle: "203.0.113.7",
      peakPerMinute: 42,
      avgPerMinute: 16,
      uaFamilies: [{ label: "Mozilla/5.0 evil ops@example.com", share: 0.5 }],
      countries: [{ code: "203.0.113.7", share: 1 }],
      pattern: "<script>",
      refusedShare: 7,
    };
    const profile = readProfile(tampered)!;
    expect(profile.topClientHandle).toBeNull();
    expect(profile.uaFamilies).toEqual([{ label: "unknown", share: 0.5 }]);
    expect(profile.countries).toEqual([]);
    expect(profile.pattern).toBe("unknown");
    expect(profile.refusedShare).toBe(0);
    expect(JSON.stringify(profile)).not.toMatch(/\d+\.\d+\.\d+\.\d+|@|script/);
  });

  it("is null for something that is not a profile", () => {
    expect(readProfile(null)).toBeNull();
    expect(readProfile("x")).toBeNull();
    expect(readProfile([])).toBeNull();
    expect(readProfile({ distinctClients: "3" })).toBeNull();
  });
});
