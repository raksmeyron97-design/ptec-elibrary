import type { PublicationReference } from "@/lib/publications";

/** Google Scholar's search for one reference: its DOI when it has one, else its text. */
export function scholarSearchUrl(reference: Pick<PublicationReference, "text" | "doi">): string {
  const query = reference.doi || reference.text.replace(/\s+/g, " ").trim().slice(0, 300);
  return `https://scholar.google.com/scholar?q=${encodeURIComponent(query)}`;
}
