// The links a thesis reference can carry.
//
// A thesis stores its references as one text field, so nothing here guesses an
// author, a year or a title. It reads two things the text states outright: a
// web address or DOI, and whether the entry is one Google Scholar can look up.

import { normalizeDoi } from "@/lib/seo/identifiers";
import { scholarSearchUrl } from "@/lib/publications/reference-links";
import { scriptOf } from "@/lib/theses/script";

const URL_RE = /https?:\/\/[^\s<>"']+/g;
const DOI_RE = /\b10\.\d{4,9}\/[^\s<>"']+/;
/** Shorter than this is a heading or a stray line, not a citation. */
const MIN_SEARCHABLE = 20;

/** An address at the end of a sentence: the full stop, and a bracket it did not open, are not part of it. */
function trimAddress(raw: string): string {
  let s = raw;
  for (;;) {
    const last = s.at(-1) ?? "";
    const opens = last === ")" ? "(" : last === "]" ? "[" : null;
    const unopened = opens !== null && s.split(last).length > s.split(opens).length;
    if (!unopened && !/[.,;:]/.test(last)) return s;
    s = s.slice(0, -1);
  }
}

export type ReferencePart = { text: string; href?: string };

/** The reference's text, with each web address in it as a part of its own. */
export function referenceParts(text: string): ReferencePart[] {
  const parts: ReferencePart[] = [];
  let at = 0;
  for (const match of text.matchAll(URL_RE)) {
    const url = trimAddress(match[0]);
    if (match.index > at) parts.push({ text: text.slice(at, match.index) });
    parts.push({ text: url, href: url });
    at = match.index + url.length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

/** The DOI the text states, bare, or null. */
export function referenceDoi(text: string): string | null {
  const found = text.match(DOI_RE)?.[0];
  return found ? normalizeDoi(trimAddress(found)) : null;
}

/**
 * The full https://doi.org address of a DOI written without one
 * ("doi:10.1000/x"). Null when the text already carries the address, which
 * `referenceParts` has made a link.
 */
export function referenceDoiHref(text: string): string | null {
  const doi = referenceDoi(text);
  return doi && !referenceParts(text).some(isDoiAddress) ? `https://doi.org/${doi}` : null;
}

function isDoiAddress({ href }: ReferencePart): boolean {
  return !!href && /^https?:\/\/(?:dx\.)?doi\.org\//i.test(href);
}

/**
 * Google Scholar's search for the reference, or null where it would find
 * nothing: a Khmer entry, or a line with no citation in it besides an address.
 */
export function referenceScholarHref(text: string): string | null {
  const doi = referenceDoi(text);
  const words = text.replace(URL_RE, " ").replace(/\s+/g, " ").trim();
  if (!doi && (scriptOf(words) === "km" || words.length < MIN_SEARCHABLE)) return null;
  return scholarSearchUrl({ text: words, doi: doi ?? undefined });
}
