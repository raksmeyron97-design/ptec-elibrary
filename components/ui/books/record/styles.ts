// The catalogue record's headings (/catalogs/[slug]): the record pages' serif
// (components/ui/record/styles.ts) at this page's larger size. A Khmer page
// gets Hanuman's room and no tracking.

export const HEADING =
  "font-record text-[28px] font-bold leading-[1.2] text-brand lg:text-[34px] [&:lang(km)]:text-[25px] [&:lang(km)]:leading-[1.6] lg:[&:lang(km)]:text-[30px]";

export const SUBHEADING = "text-[18px] font-bold leading-[1.6] text-brand [&:lang(km)]:font-kh";

export const LEAD = "mt-1.5 max-w-[68ch] text-[16px] leading-[1.65] text-text-body [&:lang(km)]:leading-[1.9]";

/** Anchor targets clear the phone's top bar. */
export const SECTION = "scroll-mt-[calc(var(--ptec-sticky-top)+1.5rem)] lg:scroll-mt-8";
