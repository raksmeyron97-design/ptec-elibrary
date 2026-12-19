// scripts/optimize-ebooks-hero.mjs
// Builds the E-Books listing's band photo (public/books/) from the graded
// original in docs/ebooks-redesign/photos/.
//
//   node scripts/optimize-ebooks-hero.mjs [source.jpg]
//
// Three widths in AVIF and WebP:
//
//   1200  phones and tablets (below lg the photo is a strip above solid navy;
//         a 390px-wide phone at 3x needs ~1170 device pixels)
//   2400  wide screens at 1x, retina laptops up to ~1200 CSS px
//   3840  wide screens at 2x (the original's own width — never upscaled)
//
// They are CSS backgrounds chosen by image-set() + media queries in
// books-motion.css, and the page preloads the same candidates with the same
// media queries (lib/books/hero-photo.ts holds both, so they cannot drift).
// public/books/ is excluded from the service worker's precache
// (lib/sw-policy.ts): a 4K photo is not offline content.
import sharp from "sharp";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const SRC = path.resolve(process.argv[2] ?? "docs/ebooks-redesign/photos/ebooks-hero-shelves-4k.jpg");
const OUT = path.resolve("public/books");
const NAME = "ebooks-hero-shelves";
const WIDTHS = [1200, 2400, 3840];

await mkdir(OUT, { recursive: true });
const { width: srcWidth } = await sharp(SRC).metadata();

for (const width of WIDTHS) {
  const w = Math.min(width, srcWidth);
  const base = sharp(SRC).rotate().resize({ width: w, withoutEnlargement: true });
  const avif = path.join(OUT, `${NAME}-${width}.avif`);
  const webp = path.join(OUT, `${NAME}-${width}.webp`);
  // The band sits under a 35–95% navy veil, so detail survives a lower
  // quality than a bare photo would; AVIF at 50 / WebP at 72 is where the
  // shelves stop changing at 1:1 behind the veil.
  const a = await base.clone().avif({ quality: 50, effort: 6 }).toFile(avif);
  const b = await base.clone().webp({ quality: 72, effort: 6 }).toFile(webp);
  console.log(`${NAME}-${width}: avif ${(a.size / 1024).toFixed(0)} KB, webp ${(b.size / 1024).toFixed(0)} KB`);
}
