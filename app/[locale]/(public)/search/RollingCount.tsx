"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/motion/play";

const ROLL_MS = 320;

/**
 * A result count that rolls to its new value. The number React renders is
 * always the true one; the roll only writes text on the way there, and a new
 * value takes over from whatever is on screen. Hidden from nothing: the page's
 * live region announces the count once, from its own text.
 */
export default function RollingCount({ value, locale }: { value: number; locale: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);

  useEffect(() => {
    const el = ref.current;
    const from = shown.current;
    if (!el || from === value || prefersReducedMotion()) {
      shown.current = value;
      return;
    }
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / ROLL_MS));
      shown.current = Math.round(from + (value - from) * (1 - (1 - p) ** 3));
      el.textContent = shown.current.toLocaleString(locale === "km" ? "en" : locale);
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    tick(start);
    return () => cancelAnimationFrame(frame);
  }, [value, locale]);

  return <span ref={ref} className="tabular-nums">{value.toLocaleString(locale === "km" ? "en" : locale)}</span>;
}
