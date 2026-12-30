// lib/nav/route-skeleton.ts
// Which page shape a route opens onto, for the skeleton shown while a tapped
// link is on its way (components/layout/NavigationSkeleton.tsx). Pure.

import { stripLocale } from "./shell-routes";

export type SkeletonShape =
  | "home" // the dark hero, then rows
  | "shelf" // photo hero with a search field, then covers (/books, /catalogs)
  | "cards" // heading, controls, picture cards (/posts, /subjects)
  | "papers" // shorter photo hero, then text rows (/theses, /journals)
  | "list" // heading, field, rows (/authors, a subject …)
  | "book" // cover beside its details, a small one on a phone too
  | "record" // navy hero with the cover and the borrow card (a catalogue record)
  | "thesis" // the same, but text only on a phone (a thesis, a journal article)
  | "paths" // navy hero with the lead path beside it, then the grade table
  | "path" // the same hero with the progress card, then the curriculum
  | "text"; // heading, then paragraphs

const DETAIL: Record<string, SkeletonShape> = {
  books: "book",
  catalogs: "record",
  theses: "thesis",
  posts: "text",
  paths: "path",
  journals: "list",
  subjects: "list",
  authors: "list",
  about: "text",
};

const ROOT: Record<string, SkeletonShape> = {
  books: "shelf",
  catalogs: "shelf",
  paths: "paths",
  posts: "cards",
  subjects: "cards",
  theses: "papers",
  journals: "papers",
  authors: "list",
  assistant: "text",
  about: "text",
  contact: "text",
  policy: "text",
  privacy: "text",
};

/** null: draw nothing. Search, the dashboard, lists, the reader and the
 *  offline pages have a loading.tsx of their own; /admin and /auth are not
 *  this site's shell. */
export function skeletonShape(pathname: string): SkeletonShape | null {
  const parts = stripLocale(pathname).split("/").filter(Boolean);
  const [section, second, third] = parts;
  if (!section) return "home";
  if (!second) return ROOT[section] ?? null;
  if (parts.length > 2 && parts.at(-1) === "metrics") return "text"; // a record's numbers
  if (section === "books" && third) return null; // the reader
  if (section === "theses" && (third || second === "summary")) return "list"; // year/…, program/…
  if (section === "journals" && second === "articles") return "thesis";
  return DETAIL[section] ?? null;
}
