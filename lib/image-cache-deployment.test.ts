// @vitest-environment node
/**
 * The optimized-image cache in production. Three files have to agree, and when
 * they did not the app could not write its cache at all, and only the log said so.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const compose = readFileSync("docker-compose.yml", "utf8").replace(/^\s*#.*$/gm, "");
const dockerfile = readFileSync("Dockerfile", "utf8");

describe("production image cache", () => {
  it("is a named volume, on a directory the image gives to nextjs before USER", () => {
    expect(compose).toContain("- image-cache:/app/.next/cache/images");
    expect(compose).toMatch(/^ {2}image-cache:$/m);
    const created = dockerfile.indexOf("mkdir -p /app/.next/cache/images && chown -R nextjs:nodejs /app/.next/cache");
    expect(created).toBeGreaterThan(-1);
    expect(created).toBeLessThan(dockerfile.indexOf("USER nextjs"));
  });

  it("does not keep the data cache across restarts: tag revalidations live in memory", () => {
    expect(compose).not.toMatch(/:\/app\/\.next\/cache(\/fetch-cache)?\s*$/m);
  });

  it("has an explicit size limit", () => {
    expect(readFileSync("next.config.ts", "utf8")).toMatch(/^\s*maximumDiskCacheSize: 512 \* 1024 \* 1024,/m);
  });

  it("writes no crash dump, which held the restart up for a minute", () => {
    expect(compose).toMatch(/core:\s+soft: 0\s+hard: 0/);
  });
});
