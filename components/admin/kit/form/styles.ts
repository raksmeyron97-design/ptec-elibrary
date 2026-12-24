/**
 * Canonical control styling for admin forms.
 *
 * These values are the ones `theses/_components/form-styles.ts` has always
 * shipped — they moved here so the field layer and its fourteen existing
 * importers read from one place instead of two. `form-styles.ts` now re-exports
 * from this module, so nothing had to be touched to adopt it and nothing
 * changed visually.
 *
 * Do not add a ninth label variant. If a form needs a different control size,
 * add a documented modifier here rather than a local class string — the panel
 * currently carries eight label styles and three input bases, and that drift is
 * exactly what this module exists to stop.
 */

/**
 * Text input / select base styling.
 *
 * Focus comes from `.focus-field`, not from a `focus:ring-*` utility. The
 * previous value hand-wrote `focus:border-brand focus:ring-[3px]`, which
 * `lib/focus-system.test.ts` did not catch because it greps for
 * `focus-visible:ring-` — and plain `focus:` paints the full ring on a mouse
 * click too, which is exactly the distinction the focus system exists to draw.
 * `.focus-field` is modality-aware: a border change on click, the halo on Tab.
 * (Flagged as a known deviation when the kit landed in 57df2b7; this is it.)
 *
 * `border-divider` at full strength rather than `/60`: at 60% the resting
 * border was 1.3:1 against white, so an empty field had no visible edge.
 */
export const INPUT_CLASS =
  "focus-field h-11 w-full rounded-lg border border-divider bg-bg-surface px-3.5 text-[15px] transition-colors duration-200 placeholder:text-text-muted/60 hover:border-border-strong disabled:cursor-not-allowed disabled:bg-paper disabled:opacity-60";

/** Field label styling. */
export const LABEL_CLASS = "block text-[15px] font-semibold text-text-heading mb-1.5";

/** Multi-line variant: the base is a fixed-height control. */
export const TEXTAREA_CLASS = `${INPUT_CLASS} h-auto py-3 leading-relaxed`;

/** Identifier-shaped values — slugs, DOIs, ISBNs — read better monospaced. */
export const MONO_INPUT_CLASS = `${INPUT_CLASS} font-mono text-xs`;

/**
 * Applied on top of the base when a control is reporting an error.
 *
 * Resting border only. The focused-while-invalid state is already handled by
 * `.focus-field[aria-invalid="true"]:focus-visible` in globals.css — which
 * `Field` triggers for free, since it sets `aria-invalid` whenever it renders
 * an error. Restating it here would give red two owners.
 */
export const INPUT_INVALID_CLASS = "border-danger hover:border-danger";

/** Hint and error share one slot, so correcting an error never shifts layout. */
export const HINT_CLASS = "mt-1.5 text-sm text-text-muted";
export const ERROR_CLASS = "mt-1.5 text-sm font-medium text-danger";

/**
 * Section heading inside a tab panel. Related fields are grouped by space and
 * a heading rather than by a nested box — a card inside a card inside a tab
 * gives three borders to look past before reaching a label.
 */
export const SECTION_TITLE_CLASS = "text-lg font-bold text-text-heading";

/** Two-column field grid. Collapses to one below `sm`. */
export const FIELD_GRID_CLASS = "grid grid-cols-1 gap-6 sm:grid-cols-2";

/** Put on a child of FIELD_GRID_CLASS that must span the full measure. */
export const FIELD_FULL_CLASS = "sm:col-span-2";

/** Dashed dropzone frame, shared by cover, avatar, logo and favicon pickers. */
export const DROPZONE_CLASS =
  "focus-field flex w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-divider bg-paper/40 p-8 text-center transition-all duration-200 hover:border-admin-accent/50 hover:bg-admin-accent-soft/40";

/* ── Button recipes ─────────────────────────────────────────────────────────
   Exported as class strings rather than components so a caller can put them on
   a <button type="submit">, an <a>, or a next/link without this module having
   to model every element. They live in this file, which has no "use client",
   so a server page can use them too. All three carry .focus-field: the admin panel's
   focus ring comes from the token system (docs/ACCESSIBILITY-FOCUS.md), never
   from a hand-written ring utility. */

export const BTN_PRIMARY =
  "focus-field inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-admin-accent px-5 text-[15px] font-semibold text-white transition-colors duration-200 hover:bg-admin-accent-hover disabled:cursor-not-allowed disabled:opacity-60";

export const BTN_SECONDARY =
  "focus-field inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-divider bg-bg-surface px-5 text-[15px] font-semibold text-text-body transition-colors duration-200 hover:bg-paper disabled:cursor-not-allowed disabled:opacity-60";

export const BTN_DANGER =
  "focus-field inline-flex h-10 items-center justify-center gap-2 rounded-lg px-5 text-[15px] font-semibold text-danger transition-colors duration-200 hover:bg-danger-soft disabled:cursor-not-allowed disabled:opacity-60";

/** The confirming button of a destructive dialog: the one place red is filled. */
export const BTN_DANGER_SOLID =
  "focus-field inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-danger px-5 text-[15px] font-semibold text-white transition-colors duration-200 hover:bg-danger/90 disabled:cursor-not-allowed disabled:opacity-60";
