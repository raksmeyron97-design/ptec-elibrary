// components/ui/books/listing/hero-search-styles.ts
//
// The listing heroes' search bar, as classes: a white 64px bar inside a
// frosted frame that turns gold while focused (listing-motion.css →
// .eb-search-frame), a pill-shaped select on the left, one navy button on the
// right.
//
// Two components draw it and must look the same: the E-Books HeroSearch (a
// client component — scope, suggestions, the `/` shortcut) and the Physical
// Library's CatalogSearchForm (a server-rendered next/form GET form, which a
// test pins as such — lib/catalogs/public-pages.test.ts). Sharing the look
// here, not the component, keeps each form's behaviour its own.
//
// The bar is white in both themes, like the hero it sits on is navy in both,
// so its text colours are fixed rather than theme tokens.

export const HERO_SEARCH_FRAME = "eb-search-frame";

export const HERO_SEARCH_BAR =
  "flex h-14 items-center gap-1.5 rounded-[14px] bg-white pl-1.5 pr-1.5 shadow-[0_10px_30px_-12px_rgb(6_11_26/0.5)] sm:h-16 sm:gap-2 sm:pl-2";

/** The wrapper <label>/<span> of the pill select: icon left, chevron right. */
export const HERO_SCOPE_WRAP = "relative flex h-11 shrink-0 items-center sm:h-12";
export const HERO_SCOPE_SELECT =
  "focus-field h-full cursor-pointer appearance-none rounded-[10px] bg-blue-50 pl-9 pr-8 text-[15px] font-semibold text-blue-700 hover:bg-blue-100";
export const HERO_SCOPE_ICON = "pointer-events-none absolute left-3 size-4 text-blue-700";
export const HERO_SCOPE_CHEVRON = "pointer-events-none absolute right-2.5 size-4 text-blue-700";

export const HERO_SEARCH_ICON = "ml-2 size-[18px] shrink-0 text-slate-500 sm:ml-1";
export const HERO_SEARCH_INPUT =
  "min-w-0 flex-1 bg-transparent text-base text-blue-950 placeholder:text-slate-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden";
export const HERO_SEARCH_SUBMIT =
  "eb-search-submit focus-field inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] bg-blue-700 px-4 text-[15px] font-semibold text-white hover:bg-plate sm:h-12 sm:px-5";
