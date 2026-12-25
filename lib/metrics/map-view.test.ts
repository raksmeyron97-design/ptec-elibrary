import { describe, expect, it } from "vitest";
import world from "@/components/metrics/world-shapes.json";
import {
  MAX_ZOOM, clampCamera, flight, labelsThatFit, lookAt, panBy, scaleOf, shadeOf, wheelRatio, wholeMap, zoomAt,
  type Box, type Camera, type View,
} from "./map-view";

const wide: View = { map: { width: 1000, height: 400 }, frame: { width: 500, height: 200 } };
const tall: View = { map: wide.map, frame: { width: 400, height: 300 } };

/** The map point under a spot of the frame. */
const under = (c: Camera, spot: { x: number; y: number }, view: View) => ({
  x: c.x + (spot.x - view.frame.width / 2) / scaleOf(c.zoom, view),
  y: c.y + (spot.y - view.frame.height / 2) / scaleOf(c.zoom, view),
});

describe("the camera", () => {
  it("never shows past the edge of the map", () => {
    expect(clampCamera({ zoom: 2, x: -50, y: 9999 }, wide)).toEqual({ zoom: 2, x: 250, y: 300 });
    expect(clampCamera({ zoom: 0.2, x: 0, y: 0 }, wide)).toEqual(wholeMap(wide));
    expect(clampCamera({ zoom: 99, x: 500, y: 200 }, wide).zoom).toBe(MAX_ZOOM);
  });

  it("centres a side that has room to spare, as on a phone", () => {
    expect(clampCamera({ zoom: 1.5, x: 500, y: 0 }, tall).y).toBe(200);
  });

  it("keeps the place under the pointer while zooming", () => {
    const from = { zoom: 2, x: 500, y: 200 };
    const spot = { x: 300, y: 80 };
    const to = zoomAt(from, 5, spot, wide);
    expect(under(to, spot, wide).x).toBeCloseTo(under(from, spot, wide).x);
    expect(under(to, spot, wide).y).toBeCloseTo(under(from, spot, wide).y);
  });

  it("moves the map with the finger, pixel for pixel", () => {
    expect(panBy({ zoom: 4, x: 500, y: 200 }, 20, -10, wide)).toEqual({ zoom: 4, x: 490, y: 205 });
  });

  it("fits an area in the frame and stops at the closest zoom allowed", () => {
    const area: Box = [600, 100, 800, 200];
    const c = lookAt(area, wide);
    expect(c).toEqual({ zoom: 4, x: 700, y: 150 });
    expect(lookAt([700, 150, 700, 150], wide, 0.5, 9).zoom).toBe(9);
  });

  it("flies from one place to the other without leaving the way between", () => {
    const from = { zoom: 1, x: 500, y: 200 };
    const to = { zoom: 8, x: 780, y: 220 };
    expect(flight(from, to, 0)).toEqual(from);
    expect(flight(from, to, 1)).toEqual(to);
    const steps = [0.1, 0.4, 0.7, 0.9].map((t) => flight(from, to, t));
    expect(steps.map((c) => c.x)).toEqual(steps.map((c) => c.x).sort((a, b) => a - b));
    expect(steps.every((c) => c.x > 500 && c.x < 780 && c.zoom > 1 && c.zoom < 8)).toBe(true);
    // Same zoom at both ends: the way must not divide by zero.
    expect(flight({ ...from, zoom: 3 }, { ...to, zoom: 3 }, 0.5).x).toBeGreaterThan(500);
  });

  it("zooms in and out by the same amount, and a mouse notch is capped", () => {
    expect(wheelRatio(-10) * wheelRatio(10)).toBeCloseTo(1);
    expect(wheelRatio(-500)).toBe(wheelRatio(-35));
  });
});

describe("shades", () => {
  it("runs from light to dark, with none for no views", () => {
    expect([0, 1, 10, 100, 300, 500, 1000].map((n) => shadeOf(n, 1000))).toEqual([0, 1, 1, 2, 3, 4, 5]);
  });
  it("gives the top country the darkest shade even with one view", () => {
    expect(shadeOf(1, 1)).toBe(5);
  });
});

describe("labels", () => {
  const frame = { width: 500, height: 200 };
  it("drops the less important of two that touch, and those without room", () => {
    const at = (x: number, room = 100) => ({ x, y: 100, width: 60, height: 16, room });
    expect(labelsThatFit([at(200), at(230), at(300), at(400, 10), at(10)], frame)).toEqual([true, false, true, false, false]);
  });
});

describe("world-shapes.json", () => {
  const codes = [...Object.keys(world.shapes), ...Object.keys(world.points)];

  it("has every place once, by its two-letter code", () => {
    expect(codes.length).toBeGreaterThan(220);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.every((code) => /^[A-Z]{2}$/.test(code))).toBe(true);
  });

  it("has the codes that Natural Earth tends to lose, and the small places", () => {
    expect(Object.keys(world.shapes)).toEqual(expect.arrayContaining(["KH", "FR", "NO", "TW", "XK", "CY", "SO", "PS", "GB", "US"]));
    expect(Object.keys(world.points)).toEqual(expect.arrayContaining(["SG", "HK", "MO", "MT", "BH", "MV", "MU"]));
    expect(codes).not.toContain("AQ");
  });

  it("cuts what crosses the edge of the map instead of drawing across it", () => {
    for (const { d } of Object.values(world.shapes)) {
      const steps = [...d.matchAll(/l([^z]*)z/g)].flatMap((m) => m[1].match(/-?(?:\d*\.\d|\d+)/g)!.map(Number));
      expect(Math.max(...steps.filter((_, i) => i % 2 === 0).map(Math.abs))).toBeLessThan(150);
    }
  });

  it("draws and names each of them, on the map", () => {
    for (const code of codes) {
      expect(world.names.en[code as "KH"], code).toBeTruthy();
      expect(world.names.km[code as "KH"], code).toMatch(/[\u1780-\u17FF]/);
    }
    for (const [code, { d, at, box }] of Object.entries(world.shapes)) {
      expect(d, code).toMatch(/^M[\d.]+ [\d.]+l[^NaI]+z$/);
      expect(at[0] >= box[0] && at[0] <= box[2] && at[1] >= box[1] && at[1] <= box[3], code).toBe(true);
    }
    for (const [x, y] of Object.values(world.points)) {
      expect(x > 0 && x < world.width && y > 0 && y < world.height).toBe(true);
    }
  });
});
