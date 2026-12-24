// The timing of the journal pages' motion (docs/journals-redesign/MOTION-PROMPT.md),
// for the few movements CSS cannot do alone. Every script-driven animation goes
// through play(), which asks for the reader's motion preference first: with
// reduced motion, or without the Web Animations API, nothing plays and the
// element is simply in its final state.

export const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export function motionAllowed(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: no-preference)").matches
  );
}

export function play(
  el: Element | null | undefined,
  frames: Keyframe[],
  duration: number,
  options: KeyframeAnimationOptions = {},
): Animation | null {
  if (!el || typeof el.animate !== "function" || !motionAllowed()) return null;
  return el.animate(frames, { duration, easing: EASE, ...options });
}
