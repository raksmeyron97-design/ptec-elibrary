import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  COLLAGE_SIZE,
  HERO_COLLAGE,
  LIFE_PANELS,
  PANEL_SIZE,
  RIBBON_MAX,
  RIBBON_ROWS,
  STATIC_PHOTOS,
  homePhotoSlot,
  planHomePhotos,
  splitRibbon,
  staticPhotoSrc,
} from "./photos";
import type { PhotoCategory } from "@/lib/types/homepage-photo";
import enMessages from "@/messages/en.json";
import kmMessages from "@/messages/km.json";

const ROOT = path.resolve(__dirname, "../..");

/** Width × height from a WebP's first chunk (lossy VP8, lossless VP8L, or VP8X). */
function webpSize(buf: Buffer): { width: number; height: number } {
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8 ") {
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") {
    return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  }
  throw new Error(`not a WebP chunk: ${chunk}`);
}

const photo = (id: string, category: PhotoCategory) => ({ id, category });
const many = (prefix: string, n: number, category: PhotoCategory) =>
  Array.from({ length: n }, (_, i) => photo(`${prefix}${i + 1}`, category));

describe("planHomePhotos — one placement rule for the homepage and the admin", () => {
  it("an empty gallery leaves every slot to the static set", () => {
    expect(planHomePhotos([])).toEqual({ collage: null, panels: null, ribbon: null });
  });

  it("a slot is all-or-nothing: three library photos do not make a collage", () => {
    const plan = planHomePhotos(many("lib", COLLAGE_SIZE - 1, "ptec-library"));
    expect(plan.collage).toBeNull();
  });

  it("fills the collage from ptec-library photos only, in display order", () => {
    const photos = [photo("ev1", "events"), ...many("lib", 5, "ptec-library")];
    const plan = planHomePhotos(photos);
    expect(plan.collage?.map((p) => p.id)).toEqual(["lib1", "lib2", "lib3", "lib4"]);
  });

  it("never places one photo in two slots", () => {
    const photos = [
      ...many("lib", 9, "ptec-library"),
      ...many("gen", 3, "general"),
      ...many("ev", 8, "events"),
    ];
    const plan = planHomePhotos(photos);
    const ids = [...(plan.collage ?? []), ...(plan.panels ?? []), ...(plan.ribbon ?? [])].map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(plan.panels).toHaveLength(PANEL_SIZE);
    expect(plan.ribbon!.length).toBeLessThanOrEqual(RIBBON_MAX);
  });

  it("an events photo is never a Life gallery panel", () => {
    const plan = planHomePhotos([...many("lib", 4, "ptec-library"), ...many("ev", 10, "events")]);
    expect(plan.panels).toBeNull();
    expect(plan.ribbon?.every((p) => p.category === "events")).toBe(true);
  });

  it("homePhotoSlot reports the same placement the page renders", () => {
    const photos = [...many("lib", 4, "ptec-library"), photo("ev1", "events")];
    const plan = planHomePhotos(photos);
    expect(homePhotoSlot(plan, "lib2")).toEqual({ slot: "collage", n: 2 });
    expect(homePhotoSlot(plan, "ev1")).toEqual({ slot: "unused" });
  });

  it("splitRibbon alternates, so both rows carry the editor's early picks", () => {
    expect(splitRibbon([1, 2, 3, 4, 5])).toEqual([[1, 3, 5], [2, 4]]);
  });
});

describe("the static set", () => {
  const keys = [...HERO_COLLAGE, ...LIFE_PANELS, ...RIBBON_ROWS[0], ...RIBBON_ROWS[1]];

  it("every photo the homepage names exists in public/home", () => {
    for (const key of [...keys, "graduation-reports", "shelves"] as const) {
      expect(existsSync(path.join(ROOT, "public", staticPhotoSrc(key))), key).toBe(true);
    }
  });

  // next/image reserves the box from these numbers before a byte arrives, so a
  // re-run of scripts/optimize-home-photos.mjs that changes a size must change
  // the catalogue too — otherwise the page shifts as each photo lands.
  it("declares each photo's real intrinsic size", () => {
    for (const [key, { width, height }] of Object.entries(STATIC_PHOTOS)) {
      const buf = readFileSync(path.join(ROOT, "public", staticPhotoSrc(key as keyof typeof STATIC_PHOTOS)));
      expect(webpSize(buf), key).toEqual({ width, height });
    }
  });

  it("every static photo has alt text in both languages", () => {
    const en = enMessages.homePage.photo as Record<string, { alt: string }>;
    const km = kmMessages.homePage.photo as Record<string, { alt: string }>;
    for (const { message } of Object.values(STATIC_PHOTOS)) {
      expect(en[message]?.alt, `en ${message}`).toBeTruthy();
      expect(km[message]?.alt, `km ${message}`).toBeTruthy();
    }
  });

  // A panel's caption says what the SPACE is for; its alt says what the
  // PHOTO shows. They are different sentences, and a caption is never the alt.
  it("every Life gallery panel has a title, a caption and its own alt, in both languages", () => {
    type Panel = { title?: string; body?: string; alt?: string };
    for (const catalogue of [enMessages, kmMessages]) {
      const photos = catalogue.homePage.photo as Record<string, Panel>;
      for (const key of LIFE_PANELS) {
        const panel = photos[STATIC_PHOTOS[key].message];
        expect(panel?.title, key).toBeTruthy();
        expect(panel?.body, key).toBeTruthy();
        expect(panel?.alt, key).toBeTruthy();
        expect(panel?.alt, key).not.toBe(panel?.body);
      }
    }
  });
});
