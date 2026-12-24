/**
 * The arithmetic of the country map: where the camera looks, how it moves, how
 * dark a country is. Client-safe and free of the DOM. The parts that listen to
 * the pointer are in components/metrics/country-map.
 */

/** `zoom` 1 shows the whole map. `x`, `y` is the map point in the middle. */
export type Camera = { zoom: number; x: number; y: number };
/** [left, top, right, bottom] */
export type Box = [number, number, number, number];
export type Size = { width: number; height: number };
/** The map and the frame it is seen through. The frame is in pixels. */
export type View = { map: Size; frame: Size };

export const MAX_ZOOM = 14;
export const SHADES = 5;

/** Nothing is left to zoom out of. Rounding leaves a trace above 1. */
export const isWhole = (zoom: number) => zoom <= 1.01;
export const isClosest = (zoom: number) => zoom >= MAX_ZOOM - 0.01;

/** Pixels per map unit. */
export function scaleOf(zoom: number, { map, frame }: View): number {
  return Math.min(frame.width / map.width, frame.height / map.height) * zoom;
}

export function wholeMap({ map }: View): Camera {
  return { zoom: 1, x: map.width / 2, y: map.height / 2 };
}

/** Keeps the frame on the map. A side that shows all of the map stays centred. */
export function clampCamera(camera: Camera, view: View): Camera {
  const zoom = Math.max(1, Math.min(MAX_ZOOM, camera.zoom));
  const scale = scaleOf(zoom, view);
  const keep = (at: number, map: number, frame: number) => {
    const half = frame / scale / 2;
    return half * 2 >= map ? map / 2 : Math.max(half, Math.min(map - half, at));
  };
  return { zoom, x: keep(camera.x, view.map.width, view.frame.width), y: keep(camera.y, view.map.height, view.frame.height) };
}

/** Zooms so that the map under one spot of the frame stays under it. */
export function zoomAt(camera: Camera, zoom: number, spot: { x: number; y: number }, view: View): Camera {
  const to = Math.max(1, Math.min(MAX_ZOOM, zoom));
  const right = spot.x - view.frame.width / 2;
  const down = spot.y - view.frame.height / 2;
  const before = scaleOf(camera.zoom, view);
  const after = scaleOf(to, view);
  return clampCamera({ zoom: to, x: camera.x + right / before - right / after, y: camera.y + down / before - down / after }, view);
}

/** Moves the map with the pointer: the distance is in pixels. */
export function panBy(camera: Camera, dx: number, dy: number, view: View): Camera {
  const scale = scaleOf(camera.zoom, view);
  return clampCamera({ zoom: camera.zoom, x: camera.x - dx / scale, y: camera.y - dy / scale }, view);
}

/** Looks at one area, which fills `share` of the frame. */
export function lookAt([left, top, right, bottom]: Box, view: View, share = 1, closest = MAX_ZOOM): Camera {
  const scale = share * Math.min(view.frame.width / (right - left || 1), view.frame.height / (bottom - top || 1));
  const zoom = Math.min(closest, scale / scaleOf(1, view));
  return clampCamera({ zoom, x: (left + right) / 2, y: (top + bottom) / 2 }, view);
}

/** One moment of a flight, `t` from 0 to 1. The zoom moves by ratio, so it
 *  feels even all the way, and the point both ends share stays still. */
export function flight(from: Camera, to: Camera, t: number): Camera {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const eased = 1 - (1 - t) ** 3;
  const ratio = to.zoom / from.zoom;
  const zoom = from.zoom * ratio ** eased;
  const along = Math.abs(ratio - 1) < 0.01 ? eased : (1 / from.zoom - 1 / zoom) / (1 / from.zoom - 1 / to.zoom);
  return { zoom, x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along };
}

/** How far one wheel event zooms. A mouse notch is capped to a trackpad's pace. */
export function wheelRatio(deltaY: number): number {
  return Math.exp(-Math.max(-35, Math.min(35, deltaY)) * 0.012);
}

/** 1 (light) to 5 (dark), 0 for no views. The scale is bent towards the small
 *  numbers: one country usually has most of the views, and an even scale would
 *  leave the rest all alike. */
export function shadeOf(count: number, max: number): number {
  if (count <= 0) return 0;
  if (count >= max) return SHADES;
  const bend = (n: number) => n ** 0.4 - 1;
  return 1 + Math.min(SHADES - 1, Math.floor((bend(count) / bend(max)) * SHADES));
}

export type Label = { x: number; y: number; width: number; height: number; room: number };

/** Which names to write, in pixels and most important first. One needs land
 *  nearly as wide as itself (`room`), and must not touch one already written. */
export function labelsThatFit(labels: Label[], frame: Size): boolean[] {
  const kept: Label[] = [];
  const gap = 4;
  return labels.map((a) => {
    const fits =
      a.room >= a.width * 0.8 &&
      a.x - a.width / 2 >= 0 && a.x + a.width / 2 <= frame.width &&
      a.y - a.height / 2 >= 0 && a.y + a.height / 2 <= frame.height &&
      kept.every((b) => Math.abs(a.x - b.x) * 2 > a.width + b.width + gap || Math.abs(a.y - b.y) * 2 > a.height + b.height + gap);
    if (fits) kept.push(a);
    return fits;
  });
}
