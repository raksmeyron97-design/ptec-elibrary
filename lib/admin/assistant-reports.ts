import "server-only";

// Reported assistant answers (0197) for /admin/assistant-reports. The reader
// who reported is deliberately not selected: staff need the question, the
// answer and the pages it cited, not a name.

import type { SupabaseClient } from "@supabase/supabase-js";
import { parseReportReason, parseRecordType, parseReportedSources, type ReportReason, type ReportedSource } from "@/lib/ai/request";
import { recordPath } from "@/lib/ask/resource-context";

export const REPORTS_PER_PAGE = 20;
export type ReportStatus = "open" | "resolved";

export interface AssistantReport {
  id: string;
  createdAt: string;
  reason: ReportReason;
  locale: "en" | "km";
  question: string;
  answer: string;
  record: { title: string; url: string } | null;
  sources: ReportedSource[];
}

export interface ReportPage {
  reports: AssistantReport[];
  counts: Record<ReportStatus, number>;
}

/** Throws when the database does not answer: "no reports" would be a claim. */
export async function getAssistantReports(db: SupabaseClient, status: ReportStatus, page: number): Promise<ReportPage> {
  const count = (of: ReportStatus) =>
    db.from("ai_answer_reports").select("id", { count: "exact", head: true }).eq("status", of);
  const from = (page - 1) * REPORTS_PER_PAGE;
  const [open, resolved, rows] = await Promise.all([
    count("open"),
    count("resolved"),
    db
      .from("ai_answer_reports")
      .select("id, created_at, reason, locale, question, answer, record_type, record_slug, record_title, sources")
      .eq("status", status)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + REPORTS_PER_PAGE - 1),
  ]);
  const failed = open.error ?? resolved.error;
  if (failed) throw new Error(`[assistant-reports] ${failed.message}`);
  const counts = { open: open.count ?? 0, resolved: resolved.count ?? 0 };
  // A page past the end is an error to PostgREST and an empty page to a person.
  if (rows.error && rows.error.code !== "PGRST103") throw new Error(`[assistant-reports] ${rows.error.message}`);

  return {
    counts,
    reports: (rows.data ?? []).map((row) => {
      const slugType = parseRecordType(row.record_type);
      return {
        id: row.id,
        createdAt: row.created_at,
        reason: parseReportReason(row.reason) ?? "facts",
        locale: row.locale === "km" ? "km" : "en",
        question: row.question,
        answer: row.answer,
        record: slugType && row.record_slug
          ? { title: row.record_title ?? row.record_slug, url: recordPath({ slug: row.record_slug, slugType }) }
          : null,
        sources: parseReportedSources(row.sources),
      };
    }),
  };
}
