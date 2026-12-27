// lib/catalogs/shelf-order.ts
//
// Call numbers as the shelves read them: "154.2 MUR" is a class number, then
// the author letters. Pure.
//
// The database cannot put them in this order: its collation ignores
// punctuation, so "154 ZAK" and "154.2 MUR" change places. A record page needs
// the true order to say which books stand beside this one.

export type CallNumber = { number: string; letters: string };

/** null when it does not begin with a Dewey class number. Khmer digits fold. */
export function parseCallNumber(raw: string | null | undefined): CallNumber | null {
  const value = (raw ?? "")
    .replace(/[\s\u200b]+/g, " ")
    .trim()
    .replace(/^[០-៩.]+/, (run) => run.replace(/[០-៩]/g, (d) => String(d.charCodeAt(0) - 0x17e0)));
  const m = value.match(/^([0-9]{3}(?:\.[0-9]+)?)(?![0-9.])\s*(.*)$/u);
  return m ? { number: m[1], letters: m[2] } : null;
}

// "en" keeps Latin letters before Khmer ones, as Koha's own call number sort does.
const letters = new Intl.Collator("en", { sensitivity: "base", numeric: true });

/** Shelf order: the class number digit by digit after the point, then the letters. */
export function compareCallNumbers(a: CallNumber, b: CallNumber): number {
  if (a.number !== b.number) return a.number < b.number ? -1 : 1;
  return letters.compare(a.letters, b.letters);
}

export type ShelfRecord = { slug: string; title: string; author: string | null; callNumber: string; copies: number };
export type ShelfNeighbours = { before: ShelfRecord[]; after: ShelfRecord[] };

/** Every record that has a call number, in shelf order. Ties end in the slug, so the order is stable. */
export function inShelfOrder(records: readonly ShelfRecord[]): ShelfRecord[] {
  return records
    .flatMap((record) => {
      const call = parseCallNumber(record.callNumber);
      return call ? [{ record, call }] : [];
    })
    .sort((a, b) => compareCallNumbers(a.call, b.call) || (a.record.slug < b.record.slug ? -1 : 1))
    .map((x) => x.record);
}

/** The books standing on each side of `slug` in an already ordered shelf. */
export function shelfNeighbours(shelf: readonly ShelfRecord[], slug: string, each: number): ShelfNeighbours {
  const at = shelf.findIndex((r) => r.slug === slug);
  if (at < 0) return { before: [], after: [] };
  return { before: shelf.slice(Math.max(0, at - each), at), after: shelf.slice(at + 1, at + 1 + each) };
}
