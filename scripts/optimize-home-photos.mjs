// scripts/optimize-home-photos.mjs
// Builds the homepage's static photo set (public/home/) from the originals in
// docs/mockups/home-redesign/photos/.
//
//   node scripts/optimize-home-photos.mjs [sourceDir]
//
// Two outputs, for two different consumers:
//
//   public/home/<name>.webp
//     Sources for next/image (the collage, the Life gallery, the ribbons, the
//     News sample and the Grow doors). next/image resizes and re-encodes on
//     request, so each file only needs to be a good master: at most 1600px
//     wide, WebP. It is never upscaled.
//
//   public/home/bands/<name>-<w>.{avif,webp}
//     The two full-bleed band backgrounds (the hero and "Library now"). These
//     are plain <picture> elements, not next/image, because the hero one is
//     the LCP candidate and must not wait on the image optimizer. Widths stop
//     at the source's own width (both originals are ~1500px, so the brief's
//     2400px ceiling is never reached — an upscale would only add bytes).
//
// The files are served from public/, which the service worker would precache
// for every visitor: "/home/" is in NEVER_PRECACHED in lib/sw-policy.ts.
//
// `.rotate()` with no argument applies the EXIF orientation, so a phone photo
// stored sideways (shelves.jpg) comes out upright.
import sharp from "sharp";
import { mkdir, readdir } from "node:fs/promises";
import path from "node:path";

const SRC = path.resolve(process.argv[2] ?? "docs/mockups/home-redesign/photos");
const OUT = path.resolve("public/home");
const BANDS_OUT = path.join(OUT, "bands");

const MASTER_MAX = 1600;

/** Band backgrounds and the widths each is published at. */
const BANDS = {
  "library-building": [640, 960, 1440],
  "students-certificates": [640, 1024, 1536],
};

async function master(file) {
  const name = path.parse(file).name;
  const input = sharp(path.join(SRC, file)).rotate();
  const { width } = await input.metadata();
  const pipeline = width > MASTER_MAX ? input.resize({ width: MASTER_MAX }) : input;
  // The seal is a white mark on transparency; keep the alpha.
  const out = path.join(OUT, `${name}.webp`);
  await pipeline.webp({ quality: name.includes("seal") ? 90 : 74, alphaQuality: 90 }).toFile(out);
  return out;
}

async function band(name, widths) {
  const file = path.join(SRC, `${name}.jpg`);
  const { width: srcWidth } = await sharp(file).rotate().metadata();
  const outs = [];
  for (const width of widths) {
    if (width > srcWidth) throw new Error(`${name}: ${width}px would upscale a ${srcWidth}px source`);
    const base = sharp(file).rotate().resize({ width });
    const stem = path.join(BANDS_OUT, `${name}-${width}`);
    await base.clone().avif({ quality: 48, effort: 6 }).toFile(`${stem}.avif`);
    await base.clone().webp({ quality: 68 }).toFile(`${stem}.webp`);
    outs.push(`${stem}.{avif,webp}`);
  }
  return outs;
}

await mkdir(BANDS_OUT, { recursive: true });
const files = (await readdir(SRC)).filter((f) => /\.(jpe?g|png)$/i.test(f)).sort();
for (const file of files) console.log(path.relative(process.cwd(), await master(file)));
for (const [name, widths] of Object.entries(BANDS)) {
  for (const out of await band(name, widths)) console.log(path.relative(process.cwd(), out));
}
