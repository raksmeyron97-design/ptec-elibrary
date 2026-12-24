// The record pages' few repeated treatments, named once: a thesis, a journal,
// an issue and a journal article all read from here.
//
// One background, hairline sections, navy headings — the same system as the
// book record page and the About pages. There is no uppercase label style any
// more: it does nothing for Khmer and reads as noise in English, so headings
// and labels are sentence case.
//
// One button in three weights. The primary weight is spent once per view: the
// reading action's main verb, repeated by the phone dock only after the
// action has scrolled away. Buttons are 48px on a phone and 44px from `lg`.

const BUTTON =
  "focus-field inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg px-[18px] text-[15px] font-semibold leading-5 transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-11 lg:text-[14.5px] [&_svg]:size-[18px] [&_svg]:shrink-0";

export const BUTTON_PRIMARY = `${BUTTON} bg-brand text-brand-contrast hover:bg-brand-hover`;

export const BUTTON_SECONDARY = `${BUTTON} border border-border-strong bg-bg-surface text-text-heading hover:border-brand hover:text-brand`;

/** A text button with a 16px icon — Save, Share, Cite, Download .txt. */
export const BUTTON_QUIET =
  "focus-field inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-[14px] font-medium text-text-heading transition-colors duration-150 hover:text-brand lg:text-[13.5px] [&_svg]:size-4 [&_svg]:shrink-0";

/** An inline text control inside running text — "and 17 more", "+11 more". */
export const TEXT_LINK_BUTTON =
  "focus-field cursor-pointer rounded-sm font-semibold text-brand underline underline-offset-[3px] hover:decoration-2";

/** A section of the right column: a hairline above it, nothing around it.
 *  Anchor targets clear the phone's top bar AND the sticky section bar. */
export const SECTION =
  "mt-8 scroll-mt-[calc(var(--ptec-sticky-top)+4rem)] border-t border-divider pt-6 lg:mt-10 lg:scroll-mt-8 lg:pt-8";

/** The section heading: Crimson Pro in navy; a Khmer page (`:lang(km)`
 *  inherits from <html lang>) gets Hanuman's room and no negative tracking. */
export const SECTION_HEADING =
  "font-record text-[24px] font-semibold leading-[1.25] text-brand lg:text-[26px] [&:lang(km)]:font-kh [&:lang(km)]:leading-[1.6] [&:lang(km)]:tracking-normal";

/** The same heading where English words inside a Khmer heading must keep the
 *  English face (journal pages): `font-record` already falls through to
 *  Hanuman for Khmer, while `font-kh` would put Hanuman first. */
export const SECTION_HEADING_LATIN_FIRST =
  "font-record text-[24px] font-semibold leading-[1.25] text-brand lg:text-[26px] [&:lang(km)]:leading-[1.6] [&:lang(km)]:tracking-normal";

/** Plain text tabs: a 2px brand underline on the active one. */
export const TEXT_TAB =
  "focus-field inline-flex min-h-10 shrink-0 cursor-pointer items-center whitespace-nowrap text-[14px] transition-colors duration-150";
export const TEXT_TAB_ON = "font-semibold text-brand shadow-[inset_0_-2px_0_var(--ptec-brand)]";
/** The same tab where the underline is a moving part of its own (lib/motion/use-gliding-marker). */
export const TEXT_TAB_CURRENT = "font-semibold text-brand";
export const TEXT_TAB_MARKER = "pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-brand";
export const TEXT_TAB_OFF = "text-text-muted hover:text-text-heading";
