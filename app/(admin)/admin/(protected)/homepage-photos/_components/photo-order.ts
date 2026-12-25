import { HOMEPAGE_PHOTO_LIMIT, homePhotoSlot, planHomePhotos, type HomePhotoSlot } from "@/lib/home/photos";
import type { HomepagePhoto } from "@/lib/types/homepage-photo";

export type SectionKey = "collage" | "panel" | "ribbon" | "unused" | "hidden";
export type PhotoSections = Record<SectionKey, HomepagePhoto[]>;

/** The photos by their place on the homepage. The homepage's own plan decides
 *  (lib/home/photos.ts), over the rows the homepage reads, so this page and
 *  the homepage cannot disagree. */
export function sectionsOf(list: HomepagePhoto[]): { sections: PhotoSections; slots: Map<string, HomePhotoSlot> } {
  const shown = list.filter((p) => p.is_active);
  const plan = planHomePhotos(shown.slice(0, HOMEPAGE_PHOTO_LIMIT));
  const slots = new Map(shown.map((p) => [p.id, homePhotoSlot(plan, p.id)]));
  return {
    slots,
    sections: {
      collage: plan.collage ?? [],
      panel: plan.panels ?? [],
      ribbon: plan.ribbon ?? [],
      unused: shown.filter((p) => slots.get(p.id)?.slot === "unused"),
      hidden: list.filter((p) => !p.is_active),
    },
  };
}

export function moveTo<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

const shownOrder = (list: HomepagePhoto[]) => {
  const { collage, panel, ribbon, unused } = sectionsOf(list).sections;
  return [...collage, ...panel, ...ribbon, ...unused].map((p) => p.id);
};

/** The list with one photo a step earlier or later on the homepage, or null
 *  when it cannot go further. A place takes photos of its own categories, so
 *  passing the photo beside it may change nothing: then it passes the next. */
export function stepPhoto(list: HomepagePhoto[], id: string, by: -1 | 1): HomepagePhoto[] | null {
  const order = shownOrder(list);
  const from = list.findIndex((p) => p.id === id);
  for (let at = order.indexOf(id) + by; at >= 0 && at < order.length; at += by) {
    const to = list.findIndex((p) => p.id === order[at]);
    // A place is filled in list order, so only the list's own direction helps.
    if (Math.sign(to - from) !== by) continue;
    const next = moveTo(list, from, to);
    if (shownOrder(next).join() !== order.join()) return next;
  }
  return null;
}
