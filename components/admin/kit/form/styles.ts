import "@/app/admin-form.css";

/**
 * Canonical control styling for admin forms. The look itself is in
 * app/admin-form.css (`af-*` classes), which this import puts on the page.
 *
 * Do not add a ninth label variant. If a form needs a different control size,
 * add a documented modifier here rather than a local class string.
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
 */
export const INPUT_CLASS = "af-input focus-field";

/** Field label styling. */
export const LABEL_CLASS = "af-label";

/** Multi-line variant. The stylesheet gives a <textarea> its own height. */
export const TEXTAREA_CLASS = INPUT_CLASS;

/** Identifier-shaped values — slugs, DOIs, ISBNs — read better monospaced. */
export const MONO_INPUT_CLASS = `${INPUT_CLASS} af-code font-mono`;

/**
 * Applied on top of the base when a control is reporting an error.
 *
 * Resting border only. The focused-while-invalid state is already handled by
 * `.focus-field[aria-invalid="true"]:focus-visible` in globals.css — which
 * `Field` triggers for free, since it sets `aria-invalid` whenever it renders
 * an error. Restating it here would give red two owners.
 */
export const INPUT_INVALID_CLASS = "af-input--bad";

/** Hint and error share one slot, so correcting an error never shifts layout. */
export const HINT_CLASS = "af-hint";
export const ERROR_CLASS = "af-error";

/**
 * Section heading inside a tab panel. Related fields are grouped by space and
 * a heading rather than by a nested box — a card inside a card inside a tab
 * gives three borders to look past before reaching a label.
 */
export const SECTION_TITLE_CLASS = "af-h";

/** Two-column field grid. Collapses to one below `sm`. */
export const FIELD_GRID_CLASS = "af-pair";

/** Put on a child of FIELD_GRID_CLASS that must span the full measure. */
export const FIELD_FULL_CLASS = "af-wide";

/** Dashed dropzone frame, shared by cover, avatar, logo and favicon pickers. */
export const DROPZONE_CLASS = "af-drop focus-field w-full";

/* ── Button recipes ─────────────────────────────────────────────────────────
   Exported as class strings rather than components so a caller can put them on
   a <button type="submit">, an <a>, or a next/link without this module having
   to model every element. They live in this file, which has no "use client",
   so a server page can use them too. All three carry .focus-field: the admin panel's
   focus ring comes from the token system (docs/ACCESSIBILITY-FOCUS.md), never
   from a hand-written ring utility.

   `bg-admin-accent` and `border-divider` stay on them because the navy page
   band (.adm-head-actions) recognises its main and its outlined buttons by
   those two classes. */

export const BTN_PRIMARY = "af-btn af-btn--main focus-field bg-admin-accent";

export const BTN_SECONDARY = "af-btn af-btn--line focus-field border-divider";

export const BTN_DANGER = "af-btn af-btn--danger focus-field";

/** An action that should not compete: Cancel, Back. */
export const BTN_QUIET = "af-btn af-btn--quiet focus-field";

/** The confirming button of a destructive dialog: the one place red is filled. */
export const BTN_DANGER_SOLID = "af-btn af-btn--danger-solid focus-field";
