// lib/home/photos.ts
//
// Which photograph goes where on the homepage — pure, so the homepage and the
// admin gallery (/admin/homepage-photos) read ONE rule and cannot disagree
// about which upload is "the hero collage".
//
// Two sources, one decision per SLOT:
//
//   1. The admin-managed gallery (migration 0118, lib/homepage-photos.ts). An
//      editor's photos win wherever there are enough of the right kind to fill
//      a slot.
//   2. The static set in public/home/ (scripts/optimize-home-photos.mjs),
//      which is what every slot falls back to.
//
// A slot is all-or-nothing. A collage of two gallery photos and two static
// ones would be four photographs from two different shoots, chosen by
// accident; a slot the gallery cannot fill keeps its designed set instead.
//
// Placement is by CATEGORY, in display order within a category:
//
//   hero collage   4 × "ptec-library"            (the building and its rooms)
//   life gallery   5 × "ptec-library"|"general"  (not already in the collage)
//   ribbons        6–14 × anything left          (events, o-bek-kaom, …)
//
// No server imports: the admin client imports `homePhotoSlot` directly.

import type { PhotoCategory } from "@/lib/types/homepage-photo";

export const COLLAGE_SIZE = 4;
export const PANEL_SIZE = 5;
export const RIBBON_MIN = 6;
export const RIBBON_MAX = 14;

/** How many active rows the homepage reads: every slot the plan can fill. */
export const HOMEPAGE_PHOTO_LIMIT = COLLAGE_SIZE + PANEL_SIZE + RIBBON_MAX;

/** The fields the plan reads — both the public and the admin row have them. */
type Placeable = { id: string; category: PhotoCategory };

export type HomePhotoPlan<T extends Placeable> = {
  /** null = the slot falls back to the static set. */
  collage: T[] | null;
  panels: T[] | null;
  ribbon: T[] | null;
};

const PANEL_CATEGORIES: readonly PhotoCategory[] = ["ptec-library", "general"];

export function planHomePhotos<T extends Placeable>(photos: readonly T[]): HomePhotoPlan<T> {
  const used = new Set<string>();
  const take = (pool: T[], min: number, max: number): T[] | null => {
    if (pool.length < min) return null;
    const picked = pool.slice(0, max);
    for (const photo of picked) used.add(photo.id);
    return picked;
  };

  const collage = take(
    photos.filter((p) => p.category === "ptec-library"),
    COLLAGE_SIZE,
    COLLAGE_SIZE,
  );
  const panels = take(
    photos.filter((p) => !used.has(p.id) && PANEL_CATEGORIES.includes(p.category)),
    PANEL_SIZE,
    PANEL_SIZE,
  );
  const ribbon = take(
    photos.filter((p) => !used.has(p.id)),
    RIBBON_MIN,
    RIBBON_MAX,
  );
  return { collage, panels, ribbon };
}

export type HomePhotoSlot =
  | { slot: "collage" | "panel" | "ribbon"; n: number }
  | { slot: "unused" };

/** Where one photo of an (active, ordered) list lands — the admin badge. */
export function homePhotoSlot<T extends Placeable>(plan: HomePhotoPlan<T>, id: string): HomePhotoSlot {
  for (const slot of ["collage", "panel", "ribbon"] as const) {
    const list = slot === "collage" ? plan.collage : slot === "panel" ? plan.panels : plan.ribbon;
    const index = list?.findIndex((p) => p.id === id) ?? -1;
    if (index >= 0) return { slot, n: index + 1 };
  }
  return { slot: "unused" };
}

// ── The static set ────────────────────────────────────────────────────────────
//
// Intrinsic sizes are the OUTPUT of scripts/optimize-home-photos.mjs (capped at
// 1600px wide), so next/image reserves the right box before a byte arrives.
// Alt text, titles and captions are messages (`homePage.photo.<key>.*`), never
// literals here: the homepage is bilingual and so is its alt text.

export const STATIC_PHOTOS = {
  "hero-reading": { width: 1536, height: 1024, message: "heroReading" },
  "hero-display": { width: 1600, height: 1200, message: "heroDisplay" },
  "study-desks-2": { width: 1600, height: 1200, message: "studyDesks2" },
  "reading-hall": { width: 1600, height: 1200, message: "readingHall" },
  "open-shelves": { width: 1280, height: 960, message: "openShelves" },
  "study-desks": { width: 1600, height: 1200, message: "studyDesks" },
  "study-rooms": { width: 1280, height: 960, message: "studyRooms" },
  "teaching-resources": { width: 1600, height: 1200, message: "teachingResources" },
  "fair-guests": { width: 1600, height: 1067, message: "fairGuests" },
  "students-group": { width: 1141, height: 677, message: "studentsGroup" },
  "senate-visit-group": { width: 1600, height: 1200, message: "senateVisitGroup" },
  "senate-visit-shelves": { width: 1600, height: 1067, message: "senateVisitShelves" },
  "fair-team": { width: 1600, height: 1067, message: "fairTeam" },
  "fair-visitor": { width: 1280, height: 960, message: "fairVisitor" },
  lab: { width: 1268, height: 882, message: "lab" },
  "policy-books": { width: 1200, height: 1600, message: "policyBooks" },
  "signature-wall": { width: 1600, height: 1067, message: "signatureWall" },
  books: { width: 1268, height: 882, message: "books" },
  "students-certificates": { width: 1536, height: 1024, message: "studentsCertificates" },
  "fair-elibrary": { width: 960, height: 1280, message: "fairElibrary" },
  "fair-booth": { width: 1280, height: 853, message: "fairBooth" },
  "policy-visitors": { width: 1600, height: 900, message: "policyVisitors" },
  action: { width: 952, height: 1274, message: "action" },
  "graduation-reports": { width: 1280, height: 960, message: "graduationReports" },
  shelves: { width: 1587, height: 1190, message: "shelves" },
} as const;

export type StaticPhotoKey = keyof typeof STATIC_PHOTOS;

export const staticPhotoSrc = (key: StaticPhotoKey) => `/home/${key}.webp`;

export const HERO_COLLAGE: readonly StaticPhotoKey[] = [
  "hero-reading",
  "hero-display",
  "study-desks-2",
  "reading-hall",
];

export const LIFE_PANELS: readonly StaticPhotoKey[] = [
  "open-shelves",
  "study-desks",
  "study-rooms",
  "teaching-resources",
  "fair-guests",
];

/** Two rows, moving in opposite directions. */
export const RIBBON_ROWS: readonly [readonly StaticPhotoKey[], readonly StaticPhotoKey[]] = [
  ["students-group", "senate-visit-group", "senate-visit-shelves", "fair-team", "fair-visitor", "lab", "policy-books"],
  ["signature-wall", "books", "students-certificates", "fair-elibrary", "fair-booth", "policy-visitors", "action"],
];

/** Split a gallery ribbon into the two rows, alternating so both rows mix
 *  the editor's order rather than one row getting all the early photos. */
export function splitRibbon<T>(photos: readonly T[]): [T[], T[]] {
  const a: T[] = [];
  const b: T[] = [];
  photos.forEach((photo, i) => (i % 2 === 0 ? a : b).push(photo));
  return [a, b];
}
