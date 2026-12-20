// lib/catalogs/subject-label.ts
//
// How the Physical Library DRAWS a record's subject. Pure.
//
// The catalogue's `category` is the librarians' own label, and in the PMB/Koha
// data it is the Dewey class written out: "370 អប់រំ និងគរុកោសល្យ" — the class
// number, a space, the Khmer class name. Two labels are not classes at all
// ("ប្រលោមលោក" fiction, "សៀវភៅសិក្សាគោល" textbooks), and older or seeded rows
// carry a plain name ("Education"). This module splits a label into what each
// surface needs, and decides nothing about which records match: the filter
// still compares the WHOLE stored string (lib/catalogs/facets.ts), so a label
// drawn here always links to exactly the records it counts.
//
//   code   the three-digit class ("370"), or null when the label has none
//   name   the label without its number ("អប់រំ និងគរុកោសល្យ")
//   short  the name up to its first "និង" (and) — "អប់រំ" — for the places
//          with room for one word: the hero pills and the tag on a cover.
//          Derived, never a second vocabulary, so a renamed class needs no
//          code change.

export type CatalogSubjectLabel = {
  code: string | null;
  name: string;
  short: string;
};

/** "370 អប់រំ …", "000 …" — a DDC hundreds class (or 370) leading the label. Khmer digits fold. */
const CODE_RE = /^\s*([0-9០-៩]{3})(?![0-9០-៩.])\s+(.+)$/u;

/** Khmer "and", as a separate word. A name is shortened at its first one. */
const AND_RE = /\s+និង/u;

const foldDigits = (s: string) => s.replace(/[០-៩]/g, (d) => String(d.charCodeAt(0) - 0x17e0));

export function parseCatalogSubject(raw: string): CatalogSubjectLabel {
  const value = raw.replace(/\s+/g, " ").trim();
  const m = value.match(CODE_RE);
  const code = m ? foldDigits(m[1]) : null;
  const name = (m ? m[2] : value).trim();
  const cut = name.search(AND_RE);
  const short = cut > 0 ? name.slice(0, cut).trim() : name;
  return { code, name, short };
}

/** "300 · វិទ្យាសាស្ត្រសង្គម" for a class, the bare name for anything else. */
export function subjectTag(label: CatalogSubjectLabel): string {
  return label.code ? `${label.code} · ${label.short}` : label.short;
}

/** "370 អប់រំ" for a class, the bare name for anything else — the hero pill. */
export function subjectPill(label: CatalogSubjectLabel): string {
  return label.code ? `${label.code} ${label.short}` : label.short;
}
