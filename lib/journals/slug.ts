import { RESERVED_JOURNAL_SLUGS } from "@/lib/journals/urls";

/**
 * A page address from a journal title: Latin letters without their accents,
 * Khmer letters kept (the app's own slug rule). Empty for a title with no
 * letters or digits. A title that lands on a reserved address ("Articles")
 * gets a suffix, because /journals/articles belongs to the article pages.
 */
export function journalSlugFromTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .slice(0, 120)
    .replace(/^-+|-+$/g, "");
  return (RESERVED_JOURNAL_SLUGS as readonly string[]).includes(slug) ? `${slug}-journal` : slug;
}
