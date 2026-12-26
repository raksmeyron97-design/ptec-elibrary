// How a search result is WORDED and drawn, once, for the row, the preview and
// the suggestions: its badge, its first action, its cover, its call number.

import Image from "next/image";
import type { ComponentProps, ReactNode } from "react";
import { BookOpen, Eye, MapPin } from "lucide-react";
import type { useTranslations } from "next-intl";
import { apa } from "@/lib/citations";
import { hasCitableMetadata } from "@/lib/books/citation";
import { citationNames } from "@/lib/resources/contributor-identity";
import { isAvailability } from "@/lib/search/availability";
import { SITE_URL } from "@/lib/seo/site";
import type { SearchResult, SearchResultType } from "@/app/api/search/native/route";

export type SearchT = ReturnType<typeof useTranslations<"search">>;

export const resultKey = (r: Pick<SearchResult, "type" | "id">) => `${r.type}:${r.id}`;

const BADGE_KEY = {
  book: "badgeBook",
  research: "badgeThesis",
  publication: "badgePublication",
  catalog: "badgeCatalog",
  learning_path: "badgeLearningPath",
  post: "badgePost",
} as const satisfies Record<SearchResultType, string>;

/** What this record IS, in the reader's language — "E-book · PDF" only when a file is actually there. */
export function badgeOf(result: SearchResult, t: SearchT): string {
  return result.type === "book" && result.format?.toUpperCase() === "PDF" && result.availability !== "metadata_only"
    ? t("badgeBookPdf")
    : t(BADGE_KEY[result.type]);
}

export function languageOf(value: string, t: SearchT): string {
  return t.has(`languageValue.${value}`) ? t(`languageValue.${value}`) : value;
}

/**
 * A thesis's programme by name. The route falls back to the bare code
 * ("b_ed_12_4") where a thesis has no subject, and no reader knows the code.
 */
export function programOf(code: string | null | undefined, t: SearchT): string | null {
  if (code === "b_ed_12_4") return t("programBEd");
  if (code === "bachelor_plus_1") return t("programBPlus1");
  return null;
}

export function availabilityOf(value: string, t: SearchT): string {
  return isAvailability(value) ? t(`availabilityValue.${value}`) : value;
}

/** "Unknown" is the route's placeholder for a record without an author, not a name. */
export function authorOf(result: SearchResult): string | null {
  const author = result.author?.trim();
  return author && author !== "Unknown" ? author : null;
}

/** Some print records file the class label inside the call number ("428 - ការប្រើភាសា / Usage GRA"): the shelf mark is the two ends. */
export function callNumberOf(result: SearchResult): string | null {
  return result.ddc?.replace(/^(\S+) - .*?(\S+)$/, "$1 $2").trim() || null;
}

/** What may be said about a print record's copies, or `null` for a digital one. */
export function copiesOf(result: SearchResult, t: SearchT): string | null {
  if (result.type !== "catalog" || result.copiesTotal == null) return null;
  // The route sends a shelf count only once availability is live
  // (CATALOG_AVAILABILITY_LIVE); until then every copy reads "available" and
  // the honest answer is the desk.
  return result.copiesAvailable != null
    ? t("copiesAvailable", { available: result.copiesAvailable, total: result.copiesTotal })
    : `${t("copiesHeld", { total: result.copiesTotal })} · ${t("askAtDesk")}`;
}

export function pathLengthOf(result: SearchResult, t: SearchT): string | null {
  if (result.type !== "learning_path") return null;
  const parts = [
    result.pathModules ? t("pathModules", { count: result.pathModules }) : null,
    result.pathSteps ? t("pathSteps", { count: result.pathSteps }) : null,
    result.pathDurationMin ? t("pathDuration", { minutes: result.pathDurationMin }) : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export type MainAction = { key: "read" | "where" | "view"; href: string; label: string; Icon: typeof BookOpen };

/**
 * The one button a result leads with. A print book's is where it stands
 * (Phase 9.2): the detail page's `#where` card holds the call number and what
 * can be said about availability. A digital record's is Read, when there is
 * something to read.
 */
export function mainActionOf(result: SearchResult, t: SearchT): MainAction {
  const viewHref = result.actions?.view ?? result.url;
  if (result.type === "catalog") return { key: "where", href: `${viewHref}#where`, label: t("actionWhere"), Icon: MapPin };
  if (result.actions?.read && result.type !== "post") return { key: "read", href: result.actions.read, label: t("actionRead"), Icon: BookOpen };
  return { key: "view", href: viewHref, label: t("actionView"), Icon: Eye };
}

/**
 * The APA reference the page can state itself, or `null`. Books and print
 * books only: a result carries everything their reference needs. A thesis or
 * an article needs its institution, volume and pages, which a search result
 * does not carry, so those link to the record's own citation panel instead of
 * printing a reference that would disagree with it.
 */
export function citationOf(result: SearchResult): string | null {
  if (result.type !== "book" && result.type !== "catalog") return null;
  const author = authorOf(result);
  const work = {
    kind: "book" as const,
    title: result.title,
    authors: author ? citationNames(author) : [],
    year: result.year ? String(result.year) : null,
    publisher: result.publisher?.trim() || null,
    url: `${SITE_URL}${result.url}`,
  };
  return hasCitableMetadata(work) ? apa(work) : null;
}

/** The query, marked like a highlighter pen wherever it stands. */
export function Marked({ text, query }: { text: string; query: string }): ReactNode {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return text;
  const hay = text.toLowerCase();
  // toLowerCase can change a string's length ("İ"); then offsets no longer line up.
  if (hay.length !== text.length) return text;
  const out: ReactNode[] = [];
  let from = 0;
  for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, from)) {
    if (at > from) out.push(text.slice(from, at));
    out.push(<mark key={at}>{text.slice(at, at + needle.length)}</mark>);
    from = at + needle.length;
  }
  out.push(text.slice(from));
  return out;
}

const COVER_TONE: Record<SearchResultType, string> = {
  book: "var(--ptec-plate)",
  research: "#14532d",
  publication: "#155e75",
  catalog: "#78350f",
  learning_path: "#881337",
  post: "#581c87",
};

/**
 * A result's cover, or its title set on a cloth-coloured board when it has
 * none. Decorative: the title stands beside it in every use.
 */
export function Cover({
  result,
  className = "",
  ...rest
}: { result: Pick<SearchResult, "type" | "title" | "coverUrl">; className?: string } & Omit<ComponentProps<"span">, "children" | "className">) {
  return (
    <span aria-hidden="true" className={`sr-cov ${result.type === "learning_path" || result.type === "post" ? "sr-cov--wide" : ""} ${className}`} {...rest}>
      {result.coverUrl ? (
        <Image src={result.coverUrl} alt="" width={168} height={235} unoptimized />
      ) : (
        <span className="sr-board" style={{ backgroundColor: COVER_TONE[result.type] }}>
          <span>{result.title}</span>
        </span>
      )}
    </span>
  );
}

export function trackSearchClick(result: SearchResult, query: string, action: string) {
  if (!query.trim()) return;
  fetch("/api/search/click", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      q: query,
      resultType: result.type,
      resultId: result.id,
      resultUrl: result.url,
      resultTitle: result.title,
      action,
    }),
    keepalive: true,
  }).catch(() => {});
}
