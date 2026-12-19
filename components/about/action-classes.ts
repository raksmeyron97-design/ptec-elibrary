// components/about/action-classes.ts
//
// The class strings behind components/about/actions.tsx, in a file of their
// own so a control that is not a link — the button that opens a dialog — can
// wear the same treatment as the links beside it.
//
// Visual rules: one filled `primary` per view; everything else is an outlined
// `secondary` or a `link` (brand text, an arrow). 8px radius; 48px tall on a
// phone and 44px from `lg`, so every target clears the 44px floor.

export type Variant = "primary" | "secondary" | "link" | "onDark";

export const VARIANTS: Record<Variant, string> = {
  primary:
    "min-h-12 rounded-lg bg-brand px-[18px] text-brand-contrast hover:bg-brand-hover lg:min-h-11",
  secondary:
    "min-h-12 rounded-lg border border-border-strong bg-bg-surface px-[18px] text-text-heading hover:border-brand hover:text-brand lg:min-h-11",
  // A text link: no box, but the hit area still clears 44px.
  link: "min-h-11 rounded text-brand hover:underline hover:underline-offset-4",
  onDark:
    "min-h-12 rounded-lg border border-white/35 px-[18px] text-white hover:bg-white/10 [--focus-color:#fff] lg:min-h-11",
};

export const BASE =
  "about-wrap inline-flex items-center justify-center gap-2 text-[14px] font-semibold transition-colors";

/** The class of one treatment, for an element that is not one of actions.tsx's links. */
export function aboutActionClass(variant: Variant = "secondary"): string {
  return `${BASE} ${VARIANTS[variant]}`;
}
