// @vitest-environment node
/** GPTBot is refused on the Koha OPAC, before the proxy, and nowhere else. */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { middleware, config } from "@/middleware";
import { isRefusedOpacCrawler } from "./opac-proxy";

const GPTBOT = "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.3; +https://openai.com/gptbot)";
const OTHERS = [
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/150.0.0.0 Safari/537.36",
];
const ask = (host: string, userAgent: string, path = "/cgi-bin/koha/opac-search.pl?q=a") =>
  middleware(new NextRequest(`https://${host}${path}`, { headers: { host, "user-agent": userAgent } }));

describe("crawlers on the Koha OPAC", () => {
  it("refuses GPTBot there with a 403, with or without a port in the host", async () => {
    for (const host of ["koha.ptec.edu.kh", "koha.ptec.edu.kh:13000"]) {
      const res = await ask(host, GPTBOT);
      expect(res.status, host).toBe(403);
      expect(res.headers.get("x-middleware-next"), host).toBeNull();
    }
  });

  it("lets every other reader and crawler through to the proxy", async () => {
    for (const ua of OTHERS) {
      const res = await ask("koha.ptec.edu.kh", ua);
      expect(res.headers.get("x-middleware-next"), ua).toBe("1");
    }
  });

  it("does not refuse GPTBot on the e-Library or the other proxied hosts", async () => {
    expect((await ask("library.ptec.edu.kh", GPTBOT, "/about")).status).not.toBe(403);
    expect((await ask("supabase.library.ptec.edu.kh", GPTBOT, "/auth/v1/health")).status).toBe(200);
    expect(isRefusedOpacCrawler("koha.ptec.edu.kh", null)).toBe(false);
  });

  it("leaves robots.txt readable: the matcher never sends it to middleware", () => {
    const re = new RegExp(`^${config.matcher[0]}$`);
    expect(re.test("/robots.txt")).toBe(false);
    expect(re.test("/cgi-bin/koha/opac-search.pl")).toBe(true);
  });
});
