// lib/ai/ask-record.ts
// What the assistant's panel shows about the record it is answering from, and
// the cited page itself for the source reader. Server-only.
//
// Both go through `resolveRecord()`, the gate scoped retrieval uses: an
// unpublished, catalogue-only or members-only book resolves to nothing, so
// neither function can say more about a document than an answer could.

import "server-only";

import { createServiceClient } from "@/lib/supabase/server";
import { evaluateThesisDownload, type ThesisPolicyRow } from "@/lib/theses/download-permission";
import { resolveThesisAccess } from "@/lib/theses/access";
import type { EvidenceRecordType } from "./evidence";
import { attachReferences } from "./citation-source";
import { getResourceReadiness } from "./readiness";
import { coverUrlOf, resolveRecord } from "./retrieval";
import { findSupport, type TextSpan } from "./support";

export interface AskRecord {
  recordType: EvidenceRecordType;
  recordId: string;
  slug: string;
  title: string;
  author: string;
  url: string;
  coverUrl: string | null;
  /** Pages with extracted text: what an answer can be drawn from. */
  readablePages: number;
  /** Pages in the document, only when the catalogue gives a believable figure. */
  totalPages: number | null;
}

const COVER_TABLE: Record<EvidenceRecordType, { table: string; columns: string }> = {
  book: { table: "books", columns: "cover_url, pages" },
  research: { table: "research_reports", columns: "cover_url" },
  publication: { table: "publications", columns: "cover_url" },
};

export async function getAskRecord(recordType: EvidenceRecordType, slug: string): Promise<AskRecord | null> {
  const record = await resolveRecord(recordType, slug);
  if (!record) return null;
  const { table, columns } = COVER_TABLE[recordType];
  const [readiness, { data }] = await Promise.all([
    getResourceReadiness(recordType, record.recordId),
    createServiceClient().from(table).select(columns).eq("id", record.recordId).maybeSingle(),
  ]);
  const row = data as { cover_url?: string | null; pages?: number | null } | null;
  const pages = Number(row?.pages ?? 0);
  return {
    recordType,
    recordId: record.recordId,
    slug: record.slug,
    title: record.title,
    author: record.author,
    url: record.url,
    coverUrl: coverUrlOf(row?.cover_url),
    readablePages: readiness.pages,
    // `books.pages` defaults to 1, and a count below what was actually read is
    // wrong. "18 of 12 pages" says nothing; no total says "18 pages".
    totalPages: pages > 1 && pages >= readiness.pages ? pages : null,
  };
}

/** Longest page text sent to the reader pane. A dense textbook page is ~4,000. */
const MAX_PAGE_CHARS = 8_000;

export interface SourcePage {
  title: string;
  author: string;
  url: string;
  page: number;
  text: string;
  /** The sentence that best supports the claim, when one clearly does. */
  mark: TextSpan | null;
  /** The text was cut, so the pane must not present it as the whole page. */
  truncated: boolean;
  citation?: string;
  reference?: string;
}

export type SourcePageResult =
  | { ok: true; source: SourcePage }
  /** `restricted`: the record exists but this reader may not read its pages. */
  | { ok: false; reason: "not_found" | "restricted" | "unavailable" };

export interface SourcePageRequest {
  recordType: EvidenceRecordType;
  slug: string;
  /** The cited page, or the first page of the cited run. */
  page: number;
  /** Last page of the run, when the citation covers several. */
  pageEnd?: number;
  /** The sentence of the answer that carries the citation. */
  claim?: string;
  userId: string;
}

export async function getSourcePage(req: SourcePageRequest): Promise<SourcePageResult> {
  const record = await resolveRecord(req.recordType, req.slug);
  if (!record) return { ok: false, reason: "not_found" };
  const db = createServiceClient();

  // A thesis the library keeps closed (top ten, or blocked by staff) is closed
  // here too: this pane shows a whole page, which is reading it.
  if (req.recordType === "research") {
    const { data, error } = await db.from("research_reports").select("*").eq("id", record.recordId).maybeSingle();
    if (error || !data) return { ok: false, reason: "unavailable" };
    const report = data as ThesisPolicyRow & { has_file?: boolean | null };
    const decision = await evaluateThesisDownload({ service: db, report, userId: req.userId });
    if (!resolveThesisAccess({ decision, hasFile: report.has_file === true, authenticated: true }).canRead) {
      return { ok: false, reason: "restricted" };
    }
  }

  const last = Math.min(Math.max(req.page, req.pageEnd ?? req.page), req.page + 2);
  const { data, error } = await db
    .from("book_pages")
    .select("page_no, content")
    .eq("record_type", req.recordType)
    .eq("record_id", record.recordId)
    .gte("page_no", req.page)
    .lte("page_no", last)
    .order("page_no", { ascending: true });
  if (error) {
    console.error("[ai/ask-record] source page:", error.message);
    return { ok: false, reason: "unavailable" };
  }
  const pages = (data ?? []).map((row) => {
    const full = String(row.content ?? "").replace(/[ \t]+/g, " ").trim();
    const text = full.slice(0, MAX_PAGE_CHARS);
    return { page: Number(row.page_no), text, truncated: full.length > text.length, support: req.claim ? findSupport(text, req.claim) : null };
  });
  if (!pages.length) return { ok: false, reason: "not_found" };
  // A merged citation covers a run: open the page that carries the claim.
  const best = pages.reduce((a, b) => ((b.support?.score ?? 0) > (a.support?.score ?? 0) ? b : a));

  const [withReference] = await attachReferences([
    { title: record.title, author: record.author, page: best.page, url: record.url, recordType: req.recordType, recordId: record.recordId },
  ]);
  return {
    ok: true,
    source: {
      title: record.title,
      author: record.author,
      url: `${record.url}?page=${best.page}`,
      page: best.page,
      text: best.text,
      mark: best.support ? { start: best.support.start, end: best.support.end } : null,
      truncated: best.truncated,
      citation: withReference?.citation,
      reference: withReference?.reference,
    },
  };
}
