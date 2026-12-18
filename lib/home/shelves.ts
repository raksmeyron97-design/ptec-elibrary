// lib/home/shelves.ts — pure rules for the homepage's "Popular right now" shelves.

const DAY_MS = 24 * 60 * 60 * 1000;

/** How far back "New this week" reaches. */
export const NEW_THIS_WEEK_DAYS = 7;

/**
 * The books that arrived in the last `days` days, in the order given.
 * A book with no `createdAt`, or one that does not parse, is left out:
 * an unknown date is not evidence that it is new.
 */
export function arrivedWithin<T extends { createdAt?: string | null }>(
  books: readonly T[],
  days: number = NEW_THIS_WEEK_DAYS,
  now: number = Date.now(),
): T[] {
  const since = now - days * DAY_MS;
  return books.filter((book) => {
    const at = book.createdAt ? Date.parse(book.createdAt) : Number.NaN;
    return Number.isFinite(at) && at >= since;
  });
}
