// lib/home/layout.ts
//
// Plain values the homepage's components share. Kept out of the component
// files so those export components only (Fast Refresh, and a server/client
// boundary that cannot hand a value across as a reference).

/** The Library now band's id — the hero's "Visit the library" link points at it. */
export const LIBRARY_NOW_ANCHOR = "visit";

/** Section H2: 30px on a phone, 40px from lg, Khmer given its 1.5 leading by
 *  `about-title`. No colour: the caller picks brand or white, never both. */
export const H2_CLASS =
  "about-title about-wrap font-record text-[30px] font-semibold leading-[1.15] lg:text-[40px]";

/** Band photo variants (scripts/optimize-home-photos.mjs). The page preloads
 *  the hero's AVIF set with these EXACT strings — a different `sizes`
 *  resolves a different candidate and the photo downloads twice. */
export const HERO_BAND = {
  avif: "/home/bands/library-building-640.avif 640w, /home/bands/library-building-960.avif 960w, /home/bands/library-building-1440.avif 1440w",
  webp: "/home/bands/library-building-640.webp 640w, /home/bands/library-building-960.webp 960w, /home/bands/library-building-1440.webp 1440w",
  fallback: "/home/bands/library-building-960.webp",
  // Phones show it as a 420px-tall strip (≈630px wide at its 3:2); from lg it
  // covers the whole band. Phones are deliberately UNDER-declared at 320px:
  // `sizes` is multiplied by the pixel ratio, so the honest 630px sent a 3x
  // phone for the 1440w file at high priority, contending with the
  // render-blocking stylesheet (the previous hero measured this). 320x3 = 960;
  // behind a 55–96% navy veil the difference does not show.
  sizes: "(max-width: 767px) 320px, (max-width: 1023px) 630px, 100vw",
  width: 1440,
  height: 959,
} as const;

/** The Library now band's photo. Lazy (well below the fold); phones show a
 *  360px strip (≈540px wide), wider screens the whole band. */
export const VISIT_BAND = {
  avif: "/home/bands/students-certificates-640.avif 640w, /home/bands/students-certificates-1024.avif 1024w, /home/bands/students-certificates-1536.avif 1536w",
  webp: "/home/bands/students-certificates-640.webp 640w, /home/bands/students-certificates-1024.webp 1024w, /home/bands/students-certificates-1536.webp 1536w",
  fallback: "/home/bands/students-certificates-1024.webp",
  sizes: "(max-width: 1023px) 540px, 100vw",
  width: 1536,
  height: 1024,
} as const;

/** True when a string is written in Khmer script — such a title gets
 *  `lang="km"` (screen readers switch voice) and the Khmer face. */
export function isKhmer(text: string | null | undefined): boolean {
  return !!text && /[ក-៿]/.test(text);
}

const KHMER_DIGITS = "០១២៣៤៥៦៧៨៩";

/** A row's gold index — "01", "02" … — in the page's own digits, so a Khmer
 *  page's "០១ · ចែករំលែក…" kicker and the steps under it count alike. */
export function ordinal(n: number, locale: string): string {
  const latin = String(n).padStart(2, "0");
  return locale === "km" ? latin.replace(/\d/g, (d) => KHMER_DIGITS[Number(d)]) : latin;
}
