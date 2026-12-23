// Shared types and pure helpers of the article form and its tabs.

import { slugify } from "@/lib/book-utils";
import type { Publication, PublicationReference } from "@/lib/publications";
import { capSlug } from "@/lib/slug";

export type EditorLocale = "en" | "km";

/** Anchor source ids — must stay in lockstep with the public renderer. */
export const SOURCE_ID: Record<EditorLocale, string> = {
  en: "abstract-en",
  km: "abstract-km",
};

/** `index` is the number readers see, and is always the place in the list. */
export function renumber(references: PublicationReference[]): PublicationReference[] {
  return references.map((reference, index) => ({ ...reference, index: index + 1 }));
}

/** What the search over the references looks in. */
export function referenceSearchText(reference: PublicationReference): string {
  const meta = reference.meta;
  const authorText = (meta?.authors ?? [])
    .map((author) =>
      typeof author === "string"
        ? author
        : [author.family, author.given, author.literal].filter(Boolean).join(" "),
    )
    .join(" ");
  return [
    reference.text,
    reference.doi,
    reference.url,
    meta?.title,
    meta?.containerTitle,
    meta?.organization,
    meta?.publisher,
    meta?.year,
    authorText,
  ]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase("en");
}

/** Put a file in storage through the admin upload route; returns its address, or throws why it failed. */
export async function uploadViaAdminApi(file: File, key: string): Promise<string> {
  const payload = new FormData();
  payload.set("file", file);
  payload.set("key", key);
  const res = await fetch("/api/admin/upload", { method: "POST", body: payload });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? `Upload failed (${res.status})`);
  }
  const { url } = await res.json();
  return url as string;
}

// A slug derived from the title is capped to its first words (SEO Phase 2.8,
// D8). SlugField derives only while the record has no slug of its own, so an
// existing record's slug — and one typed by hand — is never touched.
// No title, no slug: slugify("") falls back to "book-<timestamp>".
export const derivedSlug = (value: string) => (value.trim() ? capSlug(slugify(value)) : "");

/** The plain fields. They keep their own text and are read from the <form> by these names. */
export const SCALAR_FIELDS = [
  "title_km", "article_type", "language", "journal_name", "volume", "issue_no",
  "page_start", "page_end", "article_no", "publication_date", "doi", "license",
  "copyright", "publisher", "isbn", "keywords", "subjects",
  "table_of_contents", "learning_outcomes", "faqs",
] as const;
export type ScalarField = (typeof SCALAR_FIELDS)[number];
export type Scalars = Record<ScalarField, string>;

export function defaultsFromPublication(initial?: Publication): Scalars {
  return {
    title_km: initial?.title_km ?? "",
    article_type: initial?.article_type ?? "article",
    language: initial?.language ?? "en",
    journal_name: initial?.journal_name ?? "",
    volume: initial?.volume ?? "",
    issue_no: initial?.issue_no ?? "",
    page_start: initial?.page_start ?? "",
    page_end: initial?.page_end ?? "",
    article_no: initial?.article_no ?? "",
    publication_date: initial?.publication_date ?? "",
    doi: initial?.doi ?? "",
    license: initial?.license ?? "",
    copyright: initial?.copyright ?? "",
    publisher: initial?.publisher ?? "",
    isbn: initial?.isbn ?? "",
    keywords: (initial?.keywords ?? []).join(", "),
    subjects: (initial?.subjects ?? []).join(", "),
    table_of_contents: (initial?.table_of_contents ?? []).map((e) => (e.page ? `${e.title} :: ${e.page}` : e.title)).join("\n"),
    learning_outcomes: (initial?.learning_outcomes ?? []).join("\n"),
    faqs: (initial?.faqs ?? []).map((f) => `Q: ${f.question}\nA: ${f.answer}`).join("\n\n"),
  };
}

/** The items between commas, at most `max` of them. */
export function splitList(value: string, max: number): string[] {
  return value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, max);
}

/** The lines with something on them, at most `max`. */
export function splitLines(value: string, max: number): string[] {
  return value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, max);
}

/**
 * A line starting with "Q:" opens a new item; every following line
 * (optionally prefixed "A:") extends its answer.
 */
export function parseFaqs(raw: string): { question: string; answer: string }[] {
  const faqs: { question: string; answer: string }[] = [];
  let current: { question: string; answer: string } | null = null;
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^q\s*[:.]/i.test(trimmed)) {
      if (current?.question && current.answer) faqs.push(current);
      current = { question: trimmed.replace(/^q\s*[:.]\s*/i, ""), answer: "" };
    } else if (current) {
      const text = trimmed.replace(/^a\s*[:.]\s*/i, "");
      current.answer = current.answer ? `${current.answer} ${text}` : text;
    }
  }
  if (current?.question && current.answer) faqs.push(current);
  return faqs.slice(0, 20);
}
