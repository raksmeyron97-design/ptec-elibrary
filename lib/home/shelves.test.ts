import { describe, expect, it } from "vitest";
import { arrivedWithin } from "./shelves";

const NOW = Date.parse("2026-12-18T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

describe("arrivedWithin", () => {
  it("keeps the books added in the last seven days, in order", () => {
    const books = [
      { id: "a", createdAt: daysAgo(0) },
      { id: "b", createdAt: daysAgo(8) },
      { id: "c", createdAt: daysAgo(6.9) },
      { id: "d", createdAt: daysAgo(7) },
    ];
    expect(arrivedWithin(books, 7, NOW).map((b) => b.id)).toEqual(["a", "c", "d"]);
  });

  it("leaves out a book whose date is missing or unreadable", () => {
    const books = [{ createdAt: undefined }, { createdAt: null }, { createdAt: "not a date" }];
    expect(arrivedWithin(books, 7, NOW)).toEqual([]);
  });
});
