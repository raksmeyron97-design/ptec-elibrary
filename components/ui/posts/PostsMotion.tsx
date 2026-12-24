"use client";

import { useEffect, useRef } from "react";
import { play } from "@/lib/motion/play";

/**
 * The News & Events pages' scroll motion: a post, a photo or a section rises
 * into place the first time it comes into view, neighbours one after the
 * other, and a gold line draws itself.
 *
 * Not `.reveal` (docs/MOBILE-GLASS-UI.md rule 14): that one follows the scroll
 * position, so it plays backwards on the way up. These items move ONCE and
 * then stay put, which is what was asked for here. One IntersectionObserver,
 * no scroll listener, transform and opacity only.
 *
 * Nothing is hidden in the markup. Whatever is already on screen when this
 * starts is left alone, so the first view never blinks.
 *
 *   data-rise   rises; a `data-settle` image inside eases back to its size
 *   data-line   a gold rule, drawn from its left end
 */
export default function PostsMotion({ signature = "" }: { signature?: string }) {
  const seen = useRef<WeakSet<Element> | null>(null);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const known = (seen.current ??= new WeakSet());

    const observer = new IntersectionObserver((entries) => {
      entries
        .filter((entry) => entry.isIntersecting)
        .forEach(({ target }, i) => {
          observer.unobserve(target);
          known.add(target);
          const delay = Math.min(i, 9) * 60;
          if (target.matches("[data-line]")) {
            play(target, [{ transform: "scaleX(0)" }, { transform: "none" }], 900, { delay });
            return;
          }
          play(target, [{ opacity: 0, transform: "translateY(32px)" }, { opacity: 1, transform: "none" }], 620, { delay });
          play(target.querySelector("[data-settle]"), [{ transform: "scale(1.14)" }, { transform: "none" }], 1000, { delay });
        });
    });

    document.querySelectorAll("[data-rise], [data-line]").forEach((el) => {
      if (known.has(el)) return;
      const box = el.getBoundingClientRect();
      if (box.top < window.innerHeight && box.bottom > 0) known.add(el);
      else observer.observe(el);
    });
    return () => observer.disconnect();
  }, [signature]);

  return null;
}
