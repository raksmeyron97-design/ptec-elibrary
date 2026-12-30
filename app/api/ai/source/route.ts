// POST /api/ai/source { type, slug, page, pageEnd?, claim? }
// The text of a cited page, with the sentence that supports the claim marked
// (lib/ai/ask-record.ts, lib/ai/support.ts). Signed-in readers only.
//
// POST though it only reads: the claim is a sentence of the reader's own
// conversation, and a query string is written to every access log on the way.

import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { getSourcePage } from "@/lib/ai/ask-record";
import { parsePage, parseRecordType, parseText } from "@/lib/ai/request";
import { lockdownResponse } from "@/lib/security/lockdown";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };
const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
const STATUS = { not_found: 404, restricted: 403, unavailable: 503 } as const;

export async function POST(req: Request) {
  const locked = lockdownResponse("ai", "/api/ai/source");
  if (locked) return locked;
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return answer({ error: "auth" }, 401);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const recordType = parseRecordType(body?.type);
  const slug = parseText(body?.slug, 200);
  const page = parsePage(body?.page);
  if (!recordType || !slug || !page) return answer({ error: "bad_request" }, 400);

  // Enough to check every page of several answers, not enough to copy a book.
  const rl = await rateLimit(`ai-source:${user.id}`, 40, 10 * 60_000);
  if (!rl.success) return answer({ error: "cooldown" }, 429);
  try {
    const result = await getSourcePage({
      recordType,
      slug,
      page,
      pageEnd: parsePage(body?.pageEnd) ?? undefined,
      claim: parseText(body?.claim, 600) || undefined,
      userId: user.id,
    });
    return result.ok ? answer({ source: result.source }) : answer({ error: result.reason }, STATUS[result.reason]);
  } catch (err) {
    console.error("[/api/ai/source]", err instanceof Error ? err.message : err);
    return answer({ error: "unavailable" }, 503);
  }
}
