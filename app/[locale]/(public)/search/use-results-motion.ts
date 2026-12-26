"use client";

// The movements of the results list that a stylesheet cannot express: a row
// sliding from where it was, a cover growing from the list into the grid, and
// a cover flying into the preview. All of them run AFTER React has put the
// page in its final state, start from what the reader last saw, and animate
// transform and opacity only; play() refuses under reduced motion, so the
// final state is always what is left (lib/motion/play.ts).

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { play } from "@/lib/motion/play";

type Box = { x: number; y: number; w: number; h: number };

/** Where an element is laid out inside `root`. Offsets, not client rects: they
 *  ignore the scroll position and any transform still playing. */
function boxIn(el: HTMLElement, root: HTMLElement): Box {
  let x = 0;
  let y = 0;
  for (let node: HTMLElement | null = el; node && node !== root; node = node.offsetParent as HTMLElement | null) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

const MOVE_MS = 280;
const MORPH_MS = 380;
const FLIGHT_MS = 360;

export function useResultsMotion(listRef: RefObject<HTMLElement | null>, results: unknown, view: "list" | "covers") {
  const before = useRef<{ view: string; rows: Map<string, { row: Box; cover: Box | null }> } | null>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) {
      before.current = null;
      return;
    }
    const last = before.current;
    const rows = new Map<string, { row: Box; cover: Box | null }>();
    const top = list.getBoundingClientRect().top;
    const height = window.innerHeight;

    for (const row of list.querySelectorAll<HTMLElement>("[data-item]")) {
      const cover = row.querySelector<HTMLElement>(".sr-cov");
      const now = { row: boxIn(row, list), cover: cover && boxIn(cover, list) };
      rows.set(row.dataset.item!, now);
      const was = last?.rows.get(row.dataset.item!);
      // A row that was not here arrives by itself (.sr-row's own animation).
      if (!was || top + now.row.y > height * 1.3 || top + now.row.y + now.row.h < -height * 0.3) continue;

      if (last!.view !== view) {
        if (!cover || !was.cover || !now.cover?.w || !now.cover.h) continue;
        play(cover, [
          {
            transformOrigin: "0 0",
            transform: `translate(${was.cover.x - now.cover.x}px, ${was.cover.y - now.cover.y}px) scale(${was.cover.w / now.cover.w}, ${was.cover.h / now.cover.h})`,
          },
          { transformOrigin: "0 0", transform: "none" },
        ], MORPH_MS);
        play(row.querySelector(".sr-row-body"), [{ opacity: 0 }, { opacity: 1 }], 220, { delay: 120 });
      } else {
        const dy = was.row.y - now.row.y;
        const dx = was.row.x - now.row.x;
        if (Math.abs(dy) + Math.abs(dx) < 1) continue;
        // From further than a screen away the slide would be a streak: fade.
        play(row, Math.abs(dy) > height ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], MOVE_MS);
      }
    }
    before.current = { view, rows };
  }, [listRef, results, view]);
}

/**
 * The clicked cover flies into the preview. `launch` remembers where it stood;
 * once the preview shows that record, a copy travels from there while the
 * real one waits. A second click mid-flight replaces the first.
 */
export function useCoverFlight(previewRef: RefObject<HTMLElement | null>, shownKey: string | null) {
  const from = useRef<{ key: string; rect: DOMRect } | null>(null);
  const flying = useRef<{ ghost: HTMLElement; wait: Animation | null } | null>(null);

  const land = useCallback(() => {
    flying.current?.ghost.remove();
    flying.current?.wait?.cancel();
    flying.current = null;
  }, []);

  useLayoutEffect(() => {
    const start = from.current?.key === shownKey ? from.current.rect : null;
    from.current = null;
    land();
    const cover = previewRef.current?.querySelector<HTMLElement>("[data-preview-cover]");
    const end = cover?.getBoundingClientRect();
    if (!start?.width || !cover || !end?.width) return;

    const ghost = cover.cloneNode(true) as HTMLElement;
    ghost.classList.add("sr-ghost");
    Object.assign(ghost.style, { left: `${end.left}px`, top: `${end.top}px`, width: `${end.width}px`, height: `${end.height}px` });
    document.body.append(ghost);
    const flight = play(ghost, [
      { transform: `translate(${start.left - end.left}px, ${start.top - end.top}px) scale(${start.width / end.width}, ${start.height / end.height})` },
      { transform: "none" },
    ], FLIGHT_MS);
    if (!flight) {
      ghost.remove();
      return;
    }
    flying.current = { ghost, wait: play(cover, [{ opacity: 0 }, { opacity: 0 }], FLIGHT_MS) };
    flight.onfinish = land;
    return land;
  }, [previewRef, shownKey, land]);

  return useCallback((key: string, cover: HTMLElement | null | undefined) => {
    from.current = cover ? { key, rect: cover.getBoundingClientRect() } : null;
  }, []);
}
