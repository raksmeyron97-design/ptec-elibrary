import { describe, expect, it } from "vitest";
import { loanDays } from "./loan-days";
import { splitDisplayTitle } from "./display-title";
import { inShelfOrder, parseCallNumber, shelfNeighbours, type ShelfRecord } from "./shelf-order";

const rec = (callNumber: string, slug = callNumber): ShelfRecord => ({ slug, title: slug, author: null, callNumber, copies: 1 });

describe("call numbers", () => {
  it("splits the class number from the author letters, folding Khmer digits", () => {
    expect(parseCallNumber(" 154.2  MUR ")).toEqual({ number: "154.2", letters: "MUR" });
    expect(parseCallNumber("១៥៥.៥ យងស")).toEqual({ number: "155.5", letters: "យងស" });
    expect(parseCallNumber("370")).toEqual({ number: "370", letters: "" });
  });

  it.each([null, "", "PTEC-A", "00 សូ", "1542 MUR"])("answers null for %j", (raw) => {
    expect(parseCallNumber(raw)).toBeNull();
  });

  it("orders the numbers by place, not by size, and then the letters", () => {
    const shelf = inShelfOrder(["155.5 យងស", "154.2 MUR", "155.41822 LOU", "154 ZAK", "155.5 UNE", "no number"].map((c) => rec(c)));
    expect(shelf.map((r) => r.callNumber)).toEqual(["154 ZAK", "154.2 MUR", "155.41822 LOU", "155.5 UNE", "155.5 យងស"]);
  });

  it("finds the books on each side, and none for a book that is not there", () => {
    const shelf = inShelfOrder(["100", "101", "102", "103"].map((c) => rec(c)));
    expect(shelfNeighbours(shelf, "101", 2)).toEqual({ before: [shelf[0]], after: [shelf[2], shelf[3]] });
    expect(shelfNeighbours(shelf, "999", 2)).toEqual({ before: [], after: [] });
  });
});

describe("splitDisplayTitle", () => {
  it("keeps a short title whole and every word of a long one", () => {
    expect(splitDisplayTitle("Mindset: a guide")).toEqual({ main: "Mindset: a guide", subtitle: null });
    expect(splitDisplayTitle("Teacher Noticing: Bridging and Broadening Perspectives, Contexts")).toEqual({
      main: "Teacher Noticing",
      subtitle: "Bridging and Broadening Perspectives, Contexts",
    });
    const unmarked = "A long title that has no mark in it at all and so has to stay whole";
    expect(splitDisplayTitle(unmarked)).toEqual({ main: unmarked, subtitle: null });
  });
});

it("loan days are the Library Rules' own, and unknown for a language they do not name", () => {
  expect(loanDays("km")).toEqual({ students: 14, staff: 30 });
  expect(loanDays("EN")).toEqual({ students: 7, staff: 30 });
  expect(loanDays("fr")).toBeNull();
  expect(loanDays(null)).toBeNull();
});
