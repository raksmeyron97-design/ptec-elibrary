// lib/oai/article.ts
//
// One journal article → one feed record. Pure, so every rule about what the
// national website and the aggregators are told is tested without a database
// (article.test.ts). lib/oai/records.ts reads the rows.
//
// The Dublin Core shape follows OJS, which most journals run: the issue as
// "Journal; Vol. 7 No. 2 (2025); 114-139", each ISSN as a source of its own.
// A fact the library does not hold is left out, never guessed.

import { journalIssns } from "@/lib/journals/issn";
import { articlePath } from "@/lib/journals/urls";
import { normalizeDcLanguages, toDcDate, toOaiDatestamp, type OaiRecord } from "@/lib/oai/xml";
import { resolveDownloadAccess } from "@/lib/publications/access";
import { articleAccess } from "@/lib/publications/article-access";
import {
  academicTextToPlainText,
  normalizePublicationReferences,
} from "@/lib/publications/citations";
import { doiUrl, normalizeIssn, normalizeLicense } from "@/lib/seo/identifiers";
import { SITE_URL } from "@/lib/seo/site";

type OneOrMany<T> = T | T[] | null | undefined;

/** The linked journal. Facts of an unpublished one are not used. */
export interface OaiJournalRow {
  is_published: boolean;
  publisher_name: string | null;
  issn: string | null;
  e_issn: string | null;
  print_issn: string | null;
  updated_at: string | null;
}

export interface OaiArticleRow {
  slug: string;
  title: string;
  title_km: string | null;
  abstract: string | null;
  abstract_km: string | null;
  references: unknown;
  language: string | null;
  publication_date: string | null;
  created_at: string;
  updated_at: string | null;
  license: string | null;
  copyright: string | null;
  publisher: string | null;
  keywords: string[] | null;
  subjects: string[] | null;
  article_type: string | null;
  journal_name: string | null;
  volume: string | null;
  issue_no: string | null;
  page_start: string | null;
  page_end: string | null;
  article_no: string | null;
  doi: string | null;
  issn: string | null;
  source_url: string | null;
  has_pdf: boolean | null;
  allow_download: boolean | null;
  fulltext_redistributable: boolean | null;
  journals?: OneOrMany<OaiJournalRow>;
  publication_authorships?: { author_order: number | null; publication_authors: OneOrMany<{ full_name: string | null }> }[] | null;
}

const TYPE_LABELS: Record<string, string> = {
  article: "Journal Article",
  review: "Review Article",
  account: "Article",
  editorial: "Editorial",
};

/** COAR/OpenAIRE's marker for a work anyone may read and share. */
const OPEN_ACCESS = "info:eu-repo/semantics/openAccess";

const one = <T>(rel: OneOrMany<T>): T | null => (Array.isArray(rel) ? (rel[0] ?? null) : (rel ?? null));
const text = (value: string | null | undefined): string | null => value?.trim() || null;
const unique = (values: (string | null | undefined)[]): string[] => [
  ...new Set(values.map(text).filter((v): v is string => !!v)),
];

function publicJournal(row: OaiArticleRow): OaiJournalRow | null {
  const journal = one(row.journals);
  return journal?.is_published ? journal : null;
}

/**
 * Whether an article goes to harvesters: exactly when a reader is offered its
 * Download button. A licence that merely avoids the words "all rights
 * reserved" is not a permission, which is how a publisher's copyrighted
 * article once reached the feed.
 */
export function isHarvestable(row: OaiArticleRow): boolean {
  return resolveDownloadAccess(row).canDownload;
}

/** "Journal; Vol. 7 No. 2 (2025); 114-139", from the parts the record has. */
function citationSource(row: OaiArticleRow): string | null {
  const journal = text(row.journal_name);
  if (!journal) return null;
  const volume = text(row.volume);
  const issue = text(row.issue_no);
  const year = row.publication_date?.slice(0, 4);
  const start = text(row.page_start);
  const end = text(row.page_end);
  const numbering = [volume && `Vol. ${volume}`, issue && `No. ${issue}`, year && `(${year})`].filter(Boolean).join(" ");
  const pages = start && end && end !== start ? `${start}-${end}` : (start ?? text(row.article_no));
  return [journal, numbering, pages].filter(Boolean).join("; ");
}

function rights(row: OaiArticleRow): string[] {
  const licence = normalizeLicense(row.license);
  return unique([
    articleAccess(row).kind === "open" ? OPEN_ACCESS : null,
    ...(licence ? [licence.name, licence.url] : [row.license]),
    row.copyright,
  ]);
}

export function mapArticleRow(row: OaiArticleRow): OaiRecord {
  const journal = publicJournal(row);
  const references = normalizePublicationReferences(row.references);
  const plain = (abstract: string | null) => academicTextToPlainText(abstract, references) || null;
  const abstract = plain(row.abstract);

  // The record shows the journal's publisher and ISSNs, so it changed when the
  // journal did: a harvester asking "since when?" must be told.
  const changed = Math.max(
    new Date(row.updated_at ?? row.created_at).getTime(),
    journal?.updated_at ? new Date(journal.updated_at).getTime() : 0,
  );

  return {
    setSpec: "publication",
    localId: row.slug,
    datestamp: toOaiDatestamp(new Date(changed)),
    title: row.title,
    titleKm: khmerOf(row.title_km, row.title),
    creators: (row.publication_authorships ?? [])
      .slice()
      .sort((a, b) => (a.author_order ?? 1) - (b.author_order ?? 1))
      .map((a) => text(one(a.publication_authors)?.full_name))
      .filter((name): name is string => !!name),
    // Unknown only when an article in a journal names no publisher. Without a
    // journal the work is the college's own, as the article page says.
    publisher: text(row.publisher) ?? text(journal?.publisher_name) ?? (text(row.journal_name) ? null : undefined),
    date: toDcDate(row.publication_date),
    subjects: unique([...(row.keywords ?? []), ...(row.subjects ?? [])]),
    description: abstract,
    descriptionKm: khmerOf(plain(row.abstract_km), abstract),
    identifierUrl: `${SITE_URL}${articlePath(row.slug)}`,
    identifiers: unique([doiUrl(row.doi)]),
    sources: unique([
      citationSource(row),
      ...(journal ? journalIssns(journal).map((i) => i.value) : []),
      normalizeIssn(row.issn),
    ]),
    rights: rights(row),
    languages: normalizeDcLanguages(row.language),
    type: TYPE_LABELS[row.article_type ?? ""] ?? "Journal Article",
  };
}

/** A Khmer text, only when it is in Khmer and is not the main text again. */
function khmerOf(value: string | null, main: string | null): string | null {
  const km = text(value);
  return km && km !== text(main) && /\p{Script=Khmer}/u.test(km) ? km : null;
}
