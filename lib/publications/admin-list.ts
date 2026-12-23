// The admin list of journal articles: how a search is put to the database and
// how a long byline is shortened. Pure.

/**
 * Each character that means something to ILIKE or to the quoted filter value,
 * as it must be sent. ILIKE needs a backslash before `\`, `%` and `_`, and the
 * quotes need every backslash doubled, so those carry both layers.
 */
const LITERAL: Record<string, string> = { "\\": "\\\\\\\\", "%": "\\\\%", _: "\\\\_", '"': '\\"' };

/**
 * A title search, in English or Khmer, as a PostgREST `or` filter. What was
 * typed is looked for literally, and quoting keeps a comma or a bracket from
 * ending the filter.
 */
export function articleSearchFilter(q: string): string {
  const quoted = `"%${q.replace(/[\\%_"]/g, (c) => LITERAL[c])}%"`;
  return `title.ilike.${quoted},title_km.ilike.${quoted}`;
}

/** "A, B, C" and how many more authors there are. `author_names` is joined with ", " in author order. */
export function shortByline(authorNames: string | null, show = 3): { names: string; more: number } {
  const all = (authorNames ?? "").split(", ").filter(Boolean);
  // "and 1 more" takes as much room as the name it hides.
  if (all.length <= show + 1) return { names: all.join(", "), more: 0 };
  return { names: all.slice(0, show).join(", "), more: all.length - show };
}
