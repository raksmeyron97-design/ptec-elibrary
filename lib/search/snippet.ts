// One definition of "show the reader where the match is".
//
// Shared by /api/search/native's "found inside" cards and the AI evidence
// layer, so a page hit reads the same whether it is rendered as a search
// result or cited under an answer. Pure.

/**
 * A window of `content` centred on the first occurrence of `query`, with
 * ellipses where text was cut. Falls back to the head of the page when the
 * query does not appear literally (a semantic hit, or a match that survived
 * normalization the raw text does not).
 */
export function makeSnippet(content: string, query: string, radius = 90): string {
  const clean = content.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const idx = query ? clean.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (idx === -1) {
    const head = clean.slice(0, radius * 2).trim();
    return clean.length > head.length ? `${head}…` : head;
  }
  const start = Math.max(0, idx - radius);
  const end = Math.min(clean.length, idx + query.length + radius);
  return `${start > 0 ? "…" : ""}${clean.slice(start, end).trim()}${end < clean.length ? "…" : ""}`;
}

/**
 * U+FFFD, the private-use area and control characters (line breaks and tabs
 * aside): glyphs a PDF never mapped to characters.
 */
// eslint-disable-next-line no-control-regex -- control characters are what it looks for
const BROKEN_GLYPHS = /[\uFFFD\uE000-\uF8FF\u0000-\u0008\u000B\u000E-\u001F\u007F]/;
/** A table of contents' leaders: "Chapter 1 ............ 12", spaced or not. */
const DOT_LEADERS = /(?:[.\u2026\u00B7_]\s?){4,}/g;

/**
 * A "found inside" passage fit to show a reader, or `null` when it is not
 * text. PDF extraction leaves two kinds of rubbish: characters the file's font
 * never mapped (shown as boxes), and rows of leader dots. Dots are collapsed
 * to one ellipsis; a passage with broken glyphs, or one that is mostly not
 * letters once the dots are gone, is dropped rather than quoted.
 */
export function readableSnippet(snippet: string): string | null {
  if (BROKEN_GLYPHS.test(snippet)) return null;
  const clean = snippet.replace(DOT_LEADERS, "… ").replace(/\s+/g, " ").trim();
  const visible = clean.replace(/\s/g, "").length;
  const letters = clean.match(/[\p{L}\p{M}]/gu)?.length ?? 0;
  return visible > 0 && letters / visible >= 0.6 ? clean : null;
}
