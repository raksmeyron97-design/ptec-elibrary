import type { Box } from "@/lib/metrics/map-view";

/** components/metrics/world-shapes.json, written by scripts/build-world-map.mjs */
export type WorldShapes = {
  width: number;
  height: number;
  /** The area of the "near Cambodia" view. */
  near: Box;
  /** `at` is where a name goes, `box` the bounds of the main land. */
  shapes: Record<string, { d: string; at: [number, number]; box: Box }>;
  /** Places too small to have a shape. */
  points: Record<string, [number, number]>;
  names: { en: Record<string, string>; km: Record<string, string> };
};

let world: Promise<WorldShapes> | null = null;

/** Fetched once, and only when a map comes near the screen. A failed fetch is
 *  forgotten, so that the next map tries again. */
export function loadWorld(): Promise<WorldShapes> {
  world ??= import("../world-shapes.json").then(
    (m) => m.default as unknown as WorldShapes,
    (error) => {
      world = null;
      throw error;
    },
  );
  return world;
}
