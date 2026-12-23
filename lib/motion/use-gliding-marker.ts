"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { play } from "./motion";

type Offset = { x: number; y: number; w: number; h: number };

/** Spread on the marker: a decorative child of the CURRENT item. */
export const MARKER = { "data-marker": "", "aria-hidden": true } as const;

/**
 * The line under (or beside) the current item glides from the item before it.
 *
 * The marker is a real child of the current item, so it is already in the
 * right place in the server's HTML and with motion off. When `active` changes,
 * the new marker starts from where the old one was seen — part-way, if it was
 * still moving — and slides home. Items are found by `data-item`.
 */
export function useGlidingMarker(ref: RefObject<HTMLElement | null>, active: string, enabled: boolean) {
  const last = useRef<{ key: string; from: Offset; animation: Animation | null }>({
    key: active,
    from: { x: 0, y: 0, w: 1, h: 1 },
    animation: null,
  });

  useLayoutEffect(() => {
    const before = last.current;
    if (!enabled || before.key === active) return;
    const still = { x: 0, y: 0, w: 1, h: 1 };
    last.current = { key: active, from: still, animation: null };

    const items = [...(ref.current?.querySelectorAll<HTMLElement>("[data-item]") ?? [])];
    const a = items.find((el) => el.dataset.item === before.key)?.getBoundingClientRect();
    const target = items.find((el) => el.dataset.item === active);
    const b = target?.getBoundingClientRect();
    if (!a?.width || !b?.width) return;

    // How far the old marker still had to go when this choice was made.
    const running = before.animation?.playState === "running";
    const left = running ? 1 - (before.animation?.effect?.getComputedTiming().progress ?? 1) : 0;
    const was = {
      left: a.left + before.from.x * left,
      top: a.top + before.from.y * left,
      width: a.width * (1 + (before.from.w - 1) * left),
      height: a.height * (1 + (before.from.h - 1) * left),
    };
    const from = { x: was.left - b.left, y: was.top - b.top, w: was.width / b.width, h: was.height / b.height };
    const animation = play(
      target?.querySelector("[data-marker]"),
      [
        { transformOrigin: "0 0", transform: `translate(${from.x}px, ${from.y}px) scale(${from.w}, ${from.h})` },
        { transformOrigin: "0 0", transform: "none" },
      ],
      220,
    );
    last.current = { key: active, from, animation };
  }, [ref, active, enabled]);
}
