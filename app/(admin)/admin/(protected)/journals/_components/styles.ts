// Shared look of the admin journal pages: the form kit's own recipes at the
// journal pages' sizes (44px, 48px on a phone), and the two heading styles.
// Class strings only, so server pages and client forms can both use them.

import { BTN_DANGER, BTN_PRIMARY, BTN_SECONDARY } from "@/components/admin/kit/form";

const sized = (recipe: string) => recipe.replace("h-10", "h-12 sm:h-11");

export const PRIMARY = sized(BTN_PRIMARY);
export const SECONDARY = sized(BTN_SECONDARY);
export const DANGER = sized(BTN_DANGER);

/** One white panel per list or form. */
export const PANEL = "rounded-xl border border-divider bg-bg-surface";

export const PAGE_TITLE = "break-words font-record text-[28px] font-bold leading-[1.25] sm:text-3xl [&:lang(km)]:leading-[1.6]";
export const SECTION_TITLE = "font-record text-lg font-bold leading-snug text-text-heading [&:lang(km)]:leading-[1.6]";
export const RECORD_TITLE = "break-words font-record text-[17px] font-bold leading-snug text-text-heading [&:lang(km)]:leading-[1.6]";
/** Supporting text, with the line height Khmer needs. */
export const MUTED = "text-sm leading-6 text-text-muted [&:lang(km)]:leading-[1.75]";
export const LINK = "focus-field rounded-sm font-medium text-admin-accent-text underline-offset-2 hover:underline";
