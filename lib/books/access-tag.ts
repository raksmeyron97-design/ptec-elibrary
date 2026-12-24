/**
 * Cache tag of the records that decide who may read a book and where its file
 * is: the file route's record, the reader page's row and the restricted set.
 *
 * Expired ONLY with `updateTag()`, never with revalidateTag(tag, "max"). The
 * "books" tag uses "max", which serves the old entry once more while it
 * refreshes — right for a listing, wrong here, where "once more" is one read
 * of a book that has just been closed, from an address its file has left. And
 * the two cannot share a tag: Next applies them in turn to one entry, and a
 * later "max" moves the expiry back into the future.
 */
export const BOOK_ACCESS_TAG = "book-access";
