import { describe, expect, it } from "vitest";
import type { HomepagePhoto, PhotoCategory } from "@/lib/types/homepage-photo";
import { sectionsOf, stepPhoto } from "./photo-order";

const photo = (id: string, category: PhotoCategory, is_active = true) => ({ id, category, is_active }) as HomepagePhoto;
const ids = (list: HomepagePhoto[]) => list.map((p) => p.id).join("");

describe("homepage photo order", () => {
  const list = [photo("g", "general"), ...["a", "b", "c", "d", "e"].map((id) => photo(id, "ptec-library")), photo("h", "events", false)];

  it("groups the photos by their place, hidden ones apart", () => {
    const { sections } = sectionsOf(list);
    expect(ids(sections.collage)).toBe("abcd");
    // One general and one library photo do not fill the gallery of five.
    expect(ids(sections.unused)).toBe("ge");
    expect(ids(sections.hidden)).toBe("h");
  });

  it("moves a photo one step", () => {
    expect(ids(sectionsOf(stepPhoto(list, "b", -1)!).sections.collage)).toBe("bacd");
  });

  it("passes a photo of another category that would change nothing", () => {
    expect(ids(sectionsOf(stepPhoto(list, "d", 1)!).sections.collage)).toBe("abce");
  });

  it("stops at the ends", () => {
    expect(stepPhoto(list, "a", -1)).toBeNull();
    expect(stepPhoto(list, "e", 1)).toBeNull();
  });
});
