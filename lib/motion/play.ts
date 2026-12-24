// lib/motion/play.ts
// One guarded call to the Web Animations API, for motion a stylesheet cannot
// express: a photo growing out of its own tile, a row sliding from where it
// was. Nothing plays under reduced motion or in a browser without the API,
// and the resting state is always the final one, so content is never left
// hidden by an animation that did not run.

export const EASE = "cubic-bezier(.22,1,.36,1)";

export const prefersReducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function play(
  el: Element | null | undefined,
  frames: Keyframe[],
  duration: number,
  options: KeyframeAnimationOptions = {},
): Animation | null {
  if (!el || typeof el.animate !== "function" || prefersReducedMotion()) return null;
  return el.animate(frames, { duration, easing: EASE, fill: "backwards", ...options });
}
