"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

const EASE = "cubic-bezier(.22,1,.36,1)";

/**
 * Whatever moved since the last render slides from where it was. Mark an
 * element with `data-glide="<key>"`: the same key in a new place glides there,
 * and a key that was not on screen before fades in. Layout is never delayed —
 * the new place is already the real one, and only a transform is animated.
 *
 * Offsets, not getBoundingClientRect: they ignore scrolling and any animation
 * still running, so a quick second click starts from a true position.
 */
export function useGlide(root: RefObject<HTMLElement | null>, trigger: string) {
  const last = useRef<Map<string, { x: number; y: number; w: number }> | null>(null);

  useLayoutEffect(() => {
    if (!root.current) return;
    const before = last.current;
    const now = new Map<string, { x: number; y: number; w: number }>();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let entered = 0;
    for (const el of root.current.querySelectorAll<HTMLElement>("[data-glide]")) {
      const key = el.dataset.glide!;
      const box = { x: el.offsetLeft + ((el.offsetParent as HTMLElement | null)?.offsetLeft ?? 0), y: el.offsetTop, w: el.offsetWidth };
      now.set(key, box);
      if (!before || still || typeof el.animate !== "function") continue;
      const from = before.get(key);
      if (!from) {
        if (key.startsWith("pill")) continue; // the control itself has just appeared
        el.animate([{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "none" }], {
          duration: 380,
          delay: Math.min(entered++, 10) * 35,
          easing: EASE,
          fill: "backwards",
        });
      } else if (from.x !== box.x || from.y !== box.y) {
        // A row keeps its own box; only the switch's pill also changes width.
        const start = key.startsWith("pill") ? `translateX(${from.x - box.x}px) scaleX(${from.w / Math.max(box.w, 1)})` : `translateY(${from.y - box.y}px)`;
        el.animate([{ transform: start, transformOrigin: "0 50%" }, { transform: "none", transformOrigin: "0 50%" }], { duration: 380, easing: EASE });
      }
    }
    last.current = now;
  }, [root, trigger]);
}
