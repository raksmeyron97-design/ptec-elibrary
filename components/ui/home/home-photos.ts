// components/ui/home/home-photos.ts
//
// The plan in lib/home/photos.ts says WHICH photo goes where; this resolves
// each to the one shape the sections render — source, intrinsic size, and the
// words (alt, title, caption) in the reader's language. Gallery photos carry
// their own words from /admin/homepage-photos; static ones read them from
// `homePage.photo.*`.

import type { PublicHomepagePhoto } from "@/lib/types/homepage-photo";
import {
  HERO_COLLAGE,
  LIFE_PANELS,
  RIBBON_ROWS,
  STATIC_PHOTOS,
  planHomePhotos,
  splitRibbon,
  staticPhotoSrc,
  type StaticPhotoKey,
} from "@/lib/home/photos";

export type HomePhoto = {
  key: string;
  src: string;
  width: number;
  height: number;
  alt: string;
  /** Life panel heading; ribbon caption. */
  title: string | null;
  /** Life panel caption: what the space is for. */
  body: string | null;
  blurDataURL: string | null;
};

/** The slice of next-intl's translator this needs (`getTranslations("homePage")`). */
type Translator = {
  (key: string): string;
  has(key: string): boolean;
};

export type HomePhotoSet = {
  collage: HomePhoto[];
  panels: HomePhoto[];
  ribbons: [HomePhoto[], HomePhoto[]];
};

/** One static photo, with its words in the reader's language. */
export function staticHomePhoto(key: StaticPhotoKey, t: Translator): HomePhoto {
  const { width, height, message } = STATIC_PHOTOS[key];
  const at = (field: string) => (t.has(`photo.${message}.${field}`) ? t(`photo.${message}.${field}`) : null);
  const alt = at("alt") ?? "";
  return {
    key,
    src: staticPhotoSrc(key),
    width,
    height,
    alt,
    title: at("title") ?? alt,
    body: at("body"),
    blurDataURL: null,
  };
}

// An upload with no alt text still says something through its caption;
// dimensions missing from an old row fall back to the gallery's 4:3.
function galleryHomePhoto(photo: PublicHomepagePhoto): HomePhoto {
  return {
    key: photo.id,
    src: photo.url,
    width: photo.width ?? 1600,
    height: photo.height ?? 1200,
    alt: photo.alt || photo.caption || "",
    title: photo.caption || photo.alt || null,
    body: photo.caption && photo.alt && photo.alt !== photo.caption ? photo.alt : null,
    blurDataURL: photo.blurDataUrl,
  };
}

export function resolveHomePhotos(gallery: readonly PublicHomepagePhoto[], t: Translator): HomePhotoSet {
  const plan = planHomePhotos(gallery);
  const fromStatic = (key: StaticPhotoKey) => staticHomePhoto(key, t);
  return {
    collage: plan.collage ? plan.collage.map(galleryHomePhoto) : HERO_COLLAGE.map(fromStatic),
    panels: plan.panels ? plan.panels.map(galleryHomePhoto) : LIFE_PANELS.map(fromStatic),
    ribbons: plan.ribbon
      ? splitRibbon(plan.ribbon.map(galleryHomePhoto))
      : [RIBBON_ROWS[0].map(fromStatic), RIBBON_ROWS[1].map(fromStatic)],
  };
}
