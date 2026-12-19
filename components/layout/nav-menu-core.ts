// components/layout/nav-menu-core.ts
//
// The plain half of nav-menu.tsx: timings, the stagger, the focus ring and
// the placement arithmetic. No React here, so the component file exports
// only components and the hook (fast refresh), and the numbers can be read
// by a test without rendering anything.

import type { CSSProperties } from "react";

export function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

/** Hover intent, in ms. */
export const OPEN_DELAY = 90;
export const CLOSE_DELAY = 160;

/** Stagger step and ceiling for the rows and the feature column, in ms. */
const STAGGER_START = 40;
const STAGGER_STEP = 30;
const STAGGER_MAX = 250;

/** The `transition-delay` for the n-th element in reading order. */
export function staggerStyle(index: number): CSSProperties {
  return {
    transitionDelay: `${Math.min(STAGGER_START + index * STAGGER_STEP, STAGGER_MAX)}ms`,
  };
}

/** The focus ring every control in a panel wears. */
export const NAV_MENU_FOCUS_CLASS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-surface";

// ── Placement ───────────────────────────────────────────────────────────────

export type NavMenuPlacement = {
  /** The panel's width when there is room for it. */
  width: number;
  /** Which end of the panel the caret is measured from, and how far in it
   *  sits: Digital Library hangs to the right of its trigger, About to the
   *  left (it is the last item in the bar). */
  caretFrom: "start" | "end";
  caretOffset: number;
};

export type Position = { left: number; width: number; caret: number };

/** The page container's content box in the viewport. Mirrors the
 *  `page-container` utility in app/globals.css: --page-max wide at most, and
 *  --page-gutter (clamp(16px, 4vw, 32px)) in from each edge. */
function containerBounds() {
  const viewport = document.documentElement.clientWidth;
  const max =
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--page-max")) ||
    1440;
  const gutter = Math.min(32, Math.max(16, viewport * 0.04));
  const width = Math.min(viewport - 2 * gutter, max);
  const left = (viewport - width) / 2;
  return { left, right: left + width };
}

const CARET_INSET = 24;

export function measure(
  root: HTMLElement,
  trigger: HTMLElement,
  placement: NavMenuPlacement,
): Position {
  const bounds = containerBounds();
  const rootLeft = root.getBoundingClientRect().left;
  const box = trigger.getBoundingClientRect();
  const center = box.left + box.width / 2;
  const width = Math.min(placement.width, bounds.right - bounds.left);
  const wanted =
    placement.caretFrom === "start"
      ? center - placement.caretOffset
      : center - (width - placement.caretOffset);
  const left = Math.min(Math.max(wanted, bounds.left), bounds.right - width);
  const caret = Math.min(Math.max(center - left, CARET_INSET), width - CARET_INSET);
  return { left: left - rootLeft, width, caret };
}
