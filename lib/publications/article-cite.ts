// lib/publications/article-cite.ts
//
// Every citation format of an article, rendered on the server and handed to
// the page as strings, so the browser never receives the database row. Every
// string comes from lib/citations.ts; nothing is formatted here.

import { buildPublicationCitation, publicationCitationFile, type CiteFormat } from "@/lib/citations";
import type { Publication } from "@/lib/publications";
import type { CitationEntry } from "@/lib/theses/record";

const FORMATS: { format: CiteFormat; label: string; code: boolean }[] = [
  { format: "apa", label: "APA", code: false },
  { format: "mla", label: "MLA", code: false },
  { format: "chicago", label: "Chicago", code: false },
  { format: "ieee", label: "IEEE", code: false },
  { format: "bibtex", label: "BibTeX", code: true },
  { format: "ris", label: "RIS", code: true },
];

export function articleCitations(pub: Publication): CitationEntry[] {
  return FORMATS.map(({ format, label, code }) => ({
    format,
    label,
    code,
    text: buildPublicationCitation(format, pub),
    file: publicationCitationFile(format, pub),
  }));
}
