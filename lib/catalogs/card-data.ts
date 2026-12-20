// lib/catalogs/card-data.ts
//
// What a Physical Library card on /catalogs draws, and nothing else — the
// physical counterpart of lib/books/card-data.ts. Pure, so the page maps a
// record once on the server and the card renders plain data.
//
// Availability is reduced to the two states the card shows: "available"
// (a copy is on the shelf to borrow) and "ask" (anything else — on loan,
// reference only, in processing, no copies). The card never says more than
// the copy rows say; while CATALOG_AVAILABILITY_LIVE is off the page shows
// its notice above the grid, as it always has.

import {
  computeCopyStats,
  getCatalogAvailability,
  statsFromCounters,
  type CatalogBook,
  type CopyStatusRow,
} from "@/lib/catalog";
import { catalogDisplayTitle } from "@/lib/catalogs/display-title";
import { parseCatalogSubject, subjectTag } from "@/lib/catalogs/subject-label";

const KHMER = /[\u1780-\u17FF]/;

export type PhysicalCardData = {
  slug: string;
  /** Seeds the generated cover's palette: the record id, stable across edits. */
  seed: string;
  title: string;
  author: string | null;
  year: number | null;
  coverUrl: string | null;
  /** "300 · វិទ្យាសាស្ត្រសង្គម" — the Dewey class tag on the cover, or null. */
  subject: string | null;
  /** The Koha collection (PTEC, PTECHIST, …), top-right on the cover. */
  collection: string | null;
  availability: "available" | "ask";
  copies: { available: number; total: number };
  /** The call number, or the shelf mark standing in for one; null for neither. */
  callNumber: string | null;
  callNumberKind: "callNo" | "shelf";
};

export function toPhysicalCardData(
  book: Pick<
    CatalogBook,
    "id" | "slug" | "title" | "author" | "year" | "cover_url" | "category" | "department" | "ddc" | "shelf_location" | "copies_total" | "copies_available"
  > & { catalog_copies?: CopyStatusRow[] | null },
): PhysicalCardData {
  const stats = book.catalog_copies ? computeCopyStats(book.catalog_copies) : statsFromCounters(book);
  const ddc = book.ddc?.trim() || null;
  const shelf = book.shelf_location?.trim() || null;
  const category = book.category?.trim() || null;
  return {
    slug: book.slug,
    seed: book.id,
    title: catalogDisplayTitle(book.title),
    author: book.author?.trim() || null,
    year: book.year ?? null,
    coverUrl: book.cover_url?.trim() || null,
    subject: category ? subjectTag(parseCatalogSubject(category)) : null,
    collection: book.department?.trim() || null,
    availability: getCatalogAvailability(stats) === "available" ? "available" : "ask",
    copies: { available: stats.available, total: stats.total },
    callNumber: ddc ?? shelf,
    callNumberKind: ddc || !shelf ? "callNo" : "shelf",
  };
}

/** `lang="km"` for a string that carries Khmer, so it gets the Khmer font and line height. */
export function khmerLang(s: string | null | undefined): "km" | undefined {
  return s && KHMER.test(s) ? "km" : undefined;
}

/**
 * Cells left empty in the last row by `count` cards in a grid of `columns`:
 * what the borrowing tile spans. 0 when the last row is full — no tile then.
 */
export function tileSpan(count: number, columns: number): number {
  if (count <= 0 || columns <= 0) return 0;
  const rest = count % columns;
  return rest === 0 ? 0 : columns - rest;
}
