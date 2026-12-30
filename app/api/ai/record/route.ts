// GET /api/ai/record?type=book&slug=…
// What the assistant can answer from on this record: its title, and how many
// of its pages have readable text (lib/ai/ask-record.ts). Signed-in readers.

import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { getAskRecord } from "@/lib/ai/ask-record";
import { parseRecordType, parseText } from "@/lib/ai/request";
import { lockdownResponse } from "@/lib/security/lockdown";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };
const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });

export async function GET(req: Request) {
  const locked = lockdownResponse("ai", "/api/ai/record");
  if (locked) return locked;
  const { data: { user } } = await (await createClient()).auth.getUser();
  if (!user) return answer({ error: "auth" }, 401);

  const params = new URL(req.url).searchParams;
  const type = parseRecordType(params.get("type"));
  const slug = parseText(params.get("slug"), 200);
  if (!type || !slug) return answer({ error: "bad_request" }, 400);

  const rl = await rateLimit(`ai-record:${user.id}`, 60, 60_000);
  if (!rl.success) return answer({ error: "cooldown" }, 429);
  try {
    const record = await getAskRecord(type, slug);
    return record ? answer({ record }) : answer({ error: "not_found" }, 404);
  } catch (err) {
    console.error("[/api/ai/record]", err instanceof Error ? err.message : err);
    return answer({ error: "unavailable" }, 503);
  }
}
