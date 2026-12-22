// lib/publications/article-access.ts
//
// What a reader is TOLD about access to a journal article: one of four labels
// and the one main action that goes with it. Who may read or download is still
// decided by lib/publications/access.ts; this only names that decision, so a
// label can never promise what the file route refuses.
//
// Pure and browser-safe.

import { resolveDownloadAccess, type DownloadAccessInput } from "@/lib/publications/access";
import { safeExternalUrl } from "@/lib/authors/links";
import { doiUrl, isRedistributableLicense } from "@/lib/seo/identifiers";

export type ArticleAccessKind =
  /** Openly licensed, and the library hands out the file. */
  | "open"
  /** The library holds the file; it is read here. */
  | "readHere"
  /** No file, but a DOI or a publisher page leads to one. */
  | "publisher"
  /** No file and nowhere to send the reader. */
  | "recordOnly";

export type ArticleMainAction = "read" | "publisher" | "ask";

export interface ArticleAccessInput extends DownloadAccessInput {
  doi?: string | null;
  source_url?: string | null;
}

export interface ArticleAccess {
  kind: ArticleAccessKind;
  mainAction: ArticleMainAction;
  /** Whether a Download PDF button may sit beside the main one. */
  canDownload: boolean;
  /** The DOI, else the article's page at its publisher. Null when neither is valid. */
  publisherHref: string | null;
}

/**
 * "Open access" needs BOTH a file the library may hand out and a recognised
 * open licence. A file can be downloadable for another reason — PTEC's own
 * work with no licence stated, or a librarian's permission on a copyrighted
 * article — and that is `readHere` with `canDownload: true`, never "open".
 */
export function articleAccess(pub: ArticleAccessInput): ArticleAccess {
  const { canDownload, canReadOnline } = resolveDownloadAccess(pub);
  const publisherHref = doiUrl(pub.doi) ?? safeExternalUrl(pub.source_url);

  if (canReadOnline) {
    const open = canDownload && isRedistributableLicense(pub.license);
    return { kind: open ? "open" : "readHere", mainAction: "read", canDownload, publisherHref };
  }
  return publisherHref
    ? { kind: "publisher", mainAction: "publisher", canDownload: false, publisherHref }
    : { kind: "recordOnly", mainAction: "ask", canDownload: false, publisherHref: null };
}

export type ArticleAccessNote =
  /** The librarian's own words, shown as written. */
  | { text: string }
  /** A `publicationDetail` message key, with the licence where it names one. */
  | {
      key: "accessNoteOpen" | "accessNoteDownloadable" | "downloadReadOnlyBody" | "downloadRightsNote" | "citationOnlyNote" | "noFileBody";
      license?: string;
    };

/** The one sentence under the main button: what this reader may do, and why not more. */
export function articleAccessNote(pub: ArticleAccessInput): ArticleAccessNote {
  const { kind, canDownload } = articleAccess(pub);
  if (kind === "open") return { key: "accessNoteOpen", license: pub.license?.trim() };
  if (canDownload) return { key: "accessNoteDownloadable" };
  if (kind === "publisher") return { key: "citationOnlyNote" };
  if (kind === "recordOnly") return { key: "noFileBody" };
  // Reading only. The librarian's words can say why ("embargoed until print")
  // where a general line cannot.
  const { reason, message } = resolveDownloadAccess(pub);
  if (reason === "policy") return message ? { text: message } : { key: "downloadReadOnlyBody" };
  return { key: "downloadRightsNote" };
}
