"use client";

import { useRef, type RefObject } from "react";
import type { CatalogBook } from "@/lib/catalog";
import type { EnrichField, FillValue } from "@/lib/isbn/enrich";
import type { IsbnProvider } from "@/lib/isbn/types";
import { PROVENANCE_FIELDS, canonicalValue, type ProvenanceField, type ProvenanceHint, type ProvenanceRecord, type ProvenanceSource } from "@/lib/catalogs/provenance";

/**
 * Provenance (lib/catalogs/provenance.ts). A value a provider or a publisher
 * page put in the form is remembered with its source; after a save SUCCEEDS,
 * every provenance field whose saved value differs from the last saved one is
 * reported — with its source if the value is still exactly what was fetched,
 * otherwise as the librarian's. The server re-checks every provider credit, so
 * this is a hint, never a claim. The baseline moves on with each save
 * (`settle`), so a second save does not re-report the first one's changes.
 */
export function useFieldProvenance(
  book: CatalogBook,
  formRef: RefObject<HTMLFormElement | null>,
  keywordsRef: RefObject<string[]>,
) {
  const pending = useRef(new Map<ProvenanceField, { source: ProvenanceSource; value: string; isbn13?: string | null; host?: string | null }>());
  const baseline = useRef<ProvenanceRecord>({
    title: book.title, author: book.author, isbn: book.isbn, publisher: book.publisher, year: book.year,
    language: book.language, category: book.category, description: book.description, keywords: book.keywords ?? [],
    cover_url: book.cover_url,
  });

  function formRecord(): ProvenanceRecord {
    const el = (name: string) => (formRef.current?.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null)?.value ?? null;
    return {
      title: el("title"), author: el("author"), isbn: el("isbn"), publisher: el("publisher"), year: el("year"),
      language: el("language"), category: el("category"), description: el("description"), keywords: keywordsRef.current,
      cover_url: baseline.current.cover_url,
    };
  }

  return {
    /** What to report for this save. Read BEFORE the save, sent after it. */
    provenanceHints(formData: FormData): ProvenanceHint[] {
      const now = formRecord();
      const hints: ProvenanceHint[] = [];
      for (const field of PROVENANCE_FIELDS) {
        if (field === "cover") continue;
        const value = canonicalValue(field, now);
        if (value === canonicalValue(field, baseline.current)) continue;
        const p = pending.current.get(field);
        hints.push(p && p.value === value ? { field, source: p.source, isbn13: p.isbn13, host: p.host } : { field, source: "librarian" });
      }
      const mode = formData.get("cover_mode");
      const cover = pending.current.get("cover");
      if (mode === "import" && cover) hints.push({ field: "cover", source: cover.source, isbn13: cover.isbn13 });
      else if (mode === "upload") hints.push({ field: "cover", source: "librarian" });
      else if (mode === "external" && formData.get("cover_url") !== (book.cover_url ?? "")) hints.push({ field: "cover", source: "librarian" });
      return hints;
    },

    /** Values Fetch by ISBN put in the form, with the provider of each. */
    creditFetched(
      values: Partial<Record<EnrichField, FillValue>>,
      sources: Partial<Record<EnrichField, IsbnProvider>>,
      isbn13: string | null,
    ) {
      for (const [field, value] of Object.entries(values) as [EnrichField, FillValue][]) {
        const source = sources[field];
        if (!source) continue;
        const record: ProvenanceRecord = { ...baseline.current };
        if (field === "keywords") record.keywords = value as string[];
        else if (field !== "cover") (record as Record<string, unknown>)[field] = value;
        pending.current.set(field, { source, value: field === "cover" ? "" : canonicalValue(field, record), isbn13 });
      }
    },

    /** A description read from a publisher's page. */
    creditDescription(f: { description: string; source: "publisher" | "crossref"; host: string }) {
      const record: ProvenanceRecord = { ...baseline.current, description: f.description };
      pending.current.set("description", { source: f.source, value: canonicalValue("description", record), host: f.host });
    },

    /** The save succeeded: what the form holds is the new starting point. */
    settle() {
      baseline.current = { ...formRecord(), cover_url: baseline.current.cover_url };
      pending.current.clear();
    },
  };
}
