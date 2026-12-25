import { describe, expect, it } from "vitest";
import { folderLabel, sortFiles, spaceByShelf, spaceUnder, topFolders } from "./folders";
import type { StorageFile } from "@/lib/types/storage";

const rows = [
  { folder: "books/health/book-1", files: 2, bytes: 10 },
  { folder: "books/health/book-2", files: 1, bytes: 30 },
  { folder: "books/law/book-3", files: 1, bytes: 5 },
  { folder: "posts", files: 4, bytes: 50 },
];

describe("storage folders", () => {
  it("adds the folders of one shelf together, the biggest first", () => {
    expect(spaceByShelf(rows)).toEqual([
      { folder: "posts", files: 4, bytes: 50 },
      { folder: "books/health", files: 3, bytes: 40 },
      { folder: "books/law", files: 1, bytes: 5 },
    ]);
  });
  it("finds the top folders without listing the top, which the storage key may not open", () => {
    expect(topFolders(rows)).toEqual([
      { type: "folder", name: "books", path: "books" },
      { type: "folder", name: "posts", path: "posts" },
    ]);
  });
  it("counts what is under a folder without its namesakes", () => {
    expect(spaceUnder("books", [...rows, { folder: "books-old", files: 9, bytes: 9 }])).toEqual({ files: 4, bytes: 45 });
  });
  it("names only the first segment", () => {
    const t = Object.assign(() => "Books", { has: (k: string) => k === "books" });
    expect(folderLabel("books/health", t as never)).toBe("Books / health");
    expect(folderLabel("homework/x", t as never)).toBe("homework / x");
  });
  it("sorts without changing the list it was given", () => {
    const files = [{ size: 1 }, { size: 3 }, { size: 2 }] as StorageFile[];
    expect(sortFiles(files, "size", "desc").map((f) => f.size)).toEqual([3, 2, 1]);
    expect(files[0].size).toBe(1);
  });
});
