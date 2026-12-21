// lib/books/hero-photo.ts
//
// The E-Books band photo's preload candidates. The photo itself is a CSS
// background chosen by media queries in app/[locale]/(public)/books/
// listing-motion.css; a background is discovered only once that stylesheet has
// been parsed and the element styled, so the page preloads the SAME file
// under the SAME conditions to start the fetch with the document.
//
// The three media queries are mutually exclusive on purpose: overlapping
// conditions would preload two widths, and the browser would fetch both.
// Keep them in step with listing-motion.css (lib/books/hero-photo.test.ts reads
// the stylesheet and fails if they drift).

export const HERO_PHOTO_PRELOADS = [
  { href: "/books/ebooks-hero-shelves-1200.avif", media: "(max-width: 63.99rem)" },
  {
    href: "/books/ebooks-hero-shelves-2400.avif",
    media: "(min-width: 64rem) and (max-width: 74.99rem), (min-width: 75rem) and (max-resolution: 1.49dppx)",
  },
  { href: "/books/ebooks-hero-shelves-3840.avif", media: "(min-width: 75rem) and (min-resolution: 1.5dppx)" },
] as const;
