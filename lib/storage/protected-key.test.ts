import { describe, expect, it } from "vitest";
import { folderFor, isProtectedKey, placementOf, storageKeyOf, withStorageKey } from "./protected-key";

const HOST = "https://storage-ptec.online";

describe("where a book's file lives", () => {
  it.each(["books/education/uid/a.pdf", "books/a.pdf", "a.pdf"])("%s goes in and comes back to the same key", (key) => {
    const name = key.slice(key.lastIndexOf("/") + 1);
    const inside = `${folderFor(key, "protected")}/${name}`;
    expect(placementOf(inside)).toBe("protected");
    const back = folderFor(inside, "public");
    expect(back ? `${back}/${name}` : name).toBe(key);
  });

  it("only the category itself is protected, not a name that starts like it", () => {
    expect(isProtectedKey("protected/books/a.pdf")).toBe(true);
    expect(isProtectedKey("protected-old/a.pdf")).toBe(false);
    expect(isProtectedKey("books/protected/a.pdf")).toBe(false);
  });

  it("reads and writes addresses with Khmer and spaces unchanged", () => {
    const key = "books/ភាសា/my book.pdf";
    expect(storageKeyOf(withStorageKey(`${HOST}/files/x.pdf`, key))).toBe(key);
  });

  it("refuses an address that is not a plain file key", () => {
    expect(storageKeyOf(`${HOST}/api/x.pdf`)).toBeNull();
    expect(storageKeyOf(`${HOST}/files/books%2f..%2fsecret.pdf`)).toBeNull();
    expect(storageKeyOf("books/legacy.pdf")).toBeNull();
  });
});
