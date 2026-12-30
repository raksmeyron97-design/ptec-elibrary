// POST /api/ai/report: a reader's verdict on one answer.
//
//   { helpful: true }                      counted, nothing about it is kept
//   { reason, question, answer, … }        kept for library staff (0197),
//                                          because the reader asked them to look
//
// The question and answer come from the reader's own page, so they are what
// the reader SAYS they saw; staff see them as that, as plain text.

import { createClient, createServiceClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { logAppEvent } from "@/lib/analytics/events";
import { REPORT_LIMITS, parseProse, parseRecordType, parseReportReason, parseReportedSources, parseText } from "@/lib/ai/request";

export const runtime = "nodejs";

const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(req: Request) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return answer({ error: "auth" }, 401);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return answer({ error: "bad_request" }, 400);
  const rl = await rateLimit(`ai-report:${user.id}`, 20, 60 * 60_000);
  if (!rl.success) return answer({ error: "cooldown" }, 429);

  if (body.helpful === true) {
    logAppEvent({ kind: "ai_feedback", status: "ok", route: "/api/ai/report", detail: { verdict: "helpful" } });
    return answer({ ok: true });
  }

  const reason = parseReportReason(body.reason);
  const question = parseText(body.question, REPORT_LIMITS.question);
  const text = parseProse(body.answer, REPORT_LIMITS.answer);
  if (!reason || !question || !text) return answer({ error: "bad_request" }, 400);
  const recordType = parseRecordType(body.recordType);

  const { error } = await createServiceClient().from("ai_answer_reports").insert({
    user_id: user.id,
    reason,
    question,
    answer: text,
    locale: body.locale === "km" ? "km" : "en",
    record_type: recordType,
    record_slug: recordType ? parseText(body.recordSlug, 200) || null : null,
    record_title: recordType ? parseText(body.recordTitle, 300) || null : null,
    sources: parseReportedSources(body.sources),
  });
  if (error) {
    // Never "thank you, staff will review it" for a report nobody received.
    console.error("[/api/ai/report]", error.message);
    return answer({ error: "unavailable" }, 503);
  }
  logAppEvent({ kind: "ai_feedback", status: "ok", route: "/api/ai/report", detail: { verdict: reason } });
  return answer({ ok: true });
}
