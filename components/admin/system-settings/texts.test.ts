import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_SECTION_DOCS } from "@/lib/system-settings/defaults";
import en from "@/messages/en.json";
import { changedThings, sayingKey, thingName, thingValue } from "./texts";

const words = { on: "On", off: "Off", closed: "Closed" };

describe("system settings texts", () => {
  it("has a translation for everything the validators and actions say", () => {
    const schemas = readFileSync("lib/system-settings/schemas.ts", "utf8");
    const actions = readFileSync("app/actions/system-settings.ts", "utf8");
    const said = [
      ...[...schemas.matchAll(/fail\(\s*[^;]*?,\s*(["'`])([^;]*?)\1,?\s*\)/g)].map((m) => m[2]),
      ...[...actions.matchAll(/error:\s*(["`])(.*?)\1/g)].map((m) => m[2]),
    ].map((text) => text.replace(/\$\{\w+\}/g, "9"));
    expect(said.length).toBeGreaterThan(35);
    const keys = en.adminSystemSettings.errors as Record<string, string>;
    expect(said.filter((text) => !keys[sayingKey(text) ?? ""])).toEqual([]);
  });

  it("names what changed once, however many paths it touched", () => {
    expect(changedThings(["weekly.1.0.open", "weekly.1.0.close", "weekly.6", "closures.0.from", "closures.1", "phone"])).toEqual([
      "weekly.1",
      "weekly.6",
      "closures",
      "phone",
    ]);
  });

  it("names every field of the default documents", () => {
    const leaves = (v: unknown, path = ""): string[] =>
      v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => leaves(x, path ? `${path}.${k}` : k)) : [path];
    const t = ((key: string) => key) as never;
    for (const doc of Object.values(DEFAULT_SECTION_DOCS)) {
      for (const thing of changedThings(leaves(doc))) expect(thingName(thing, t, () => "Monday"), thing).not.toBe(thing);
    }
  });

  it("writes values out for comparing", () => {
    const hours = { weekly: { "1": [{ open: "07:00", close: "17:00" }], "2": [] }, closures: [{ from: "2027-01-01", to: "2027-01-01", reason: { en: "", km: "" } }] };
    expect(thingValue(hours, "weekly.1", words)).toBe("07:00–17:00");
    expect(thingValue(hours, "weekly.2", words)).toBe("Closed");
    expect(thingValue(hours, "closures", words)).toBe("2027-01-01");
    expect(thingValue({ ...DEFAULT_SECTION_DOCS.seo, indexingEnabled: false }, "indexingEnabled", words)).toBe("Off");
  });
});
