"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { play } from "@/lib/motion/play";

type Place = { x: number; y: number };

/** Where each post sits INSIDE the list, so scrolling does not count as moving. */
function places(list: HTMLElement): Map<string, Place> {
  return new Map(
    Array.from(list.querySelectorAll<HTMLElement>(":scope > [data-id]"), (el) => [
      el.dataset.id!,
      { x: el.offsetLeft, y: el.offsetTop },
    ]),
  );
}

/**
 * The grid of posts. When a filter, an order or a page changes, posts that
 * stay slide from their old place to the new one and posts that arrive fade
 * in, so a reader sees what the choice did. `signature` is the ids in order.
 */
export default function PostsList({
  signature,
  className,
  children,
}: {
  signature: string;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLOListElement>(null);
  const before = useRef<Map<string, Place> | null>(null);

  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    const was = before.current;
    const now = places(list);
    before.current = now;
    if (!was) return;
    for (const el of list.querySelectorAll<HTMLElement>(":scope > [data-id]")) {
      el.getAnimations?.().forEach((a) => a.cancel());
      const from = was.get(el.dataset.id!);
      const to = now.get(el.dataset.id!)!;
      const x = from ? from.x - to.x : 0;
      const y = from ? from.y - to.y : 0;
      const distance = Math.hypot(x, y);
      if (!from || distance > 900) {
        play(el, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], 200);
      } else if (distance > 1) {
        play(el, [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], 260);
      }
    }
  }, [signature]);

  // A resized window moves every post without a choice being made.
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      before.current = places(list);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  return (
    <ol ref={ref} className={`relative list-none ${className}`}>
      {children}
    </ol>
  );
}
