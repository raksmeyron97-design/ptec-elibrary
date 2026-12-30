// lib/ai/request.ts
// Reading the small inputs the assistant's side endpoints take. Pure.

import type { EvidenceRecordType } from "./evidence";

const RECORD_TYPES: ReadonlySet<string> = new Set(["book", "research", "publication"]);

export function parseRecordType(value: unknown): EvidenceRecordType | null {
  return typeof value === "string" && RECORD_TYPES.has(value) ? (value as EvidenceRecordType) : null;
}

/** One line of text, control characters removed, cut to `max`. "" when absent. */
export function parseText(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max) : "";
}

/** Multi-line text: line breaks survive, other control characters do not. */
export function parseProse(value: unknown, max: number): string {
  return typeof value === "string"
    ? value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").trim().slice(0, max)
    : "";
}

export function parsePage(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n < 100_000 ? n : null;
}

/** Why a reader says an answer is wrong. Mirrors the CHECK in migration 0197. */
export const REPORT_REASONS = ["facts", "page", "language", "off_topic"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export function parseReportReason(value: unknown): ReportReason | null {
  return REPORT_REASONS.find((r) => r === value) ?? null;
}

export const REPORT_LIMITS = { question: 500, answer: 6_000, sources: 8 } as const;

export interface ReportedSource {
  title: string;
  page: number | null;
  url: string;
}

/** Cited pages as sent back by the page. Only site paths survive: staff click these. */
export function parseReportedSources(value: unknown): ReportedSource[] {
  if (!Array.isArray(value)) return [];
  const out: ReportedSource[] = [];
  for (const item of value.slice(0, REPORT_LIMITS.sources)) {
    if (typeof item !== "object" || item === null) continue;
    const { title, page, url } = item as Record<string, unknown>;
    const path = parseText(url, 300);
    // The parsed host, not a prefix test: "/\evil.test" is another site.
    if (!path.startsWith("/") || new URL(path, "https://library.invalid").host !== "library.invalid") continue;
    const name = parseText(title, 200);
    if (name) out.push({ title: name, page: parsePage(page), url: path });
  }
  return out;
}
