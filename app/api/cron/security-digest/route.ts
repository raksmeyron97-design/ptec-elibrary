import { NextRequest, NextResponse } from "next/server";
import { logSecurityEvent } from "@/lib/security-log";
import { verifyBearer } from "@/lib/security/bearer";
import { runSecurityDigest } from "@/lib/security/digest-run";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * GET /api/cron/security-digest
 *
 * The daily security digest, with the week added on Mondays. Sent once per
 * Phnom Penh day whoever calls it: ptec-security-digest.timer on the box at
 * 08:00, and .github/workflows/cron.yml as the backstop.
 *
 * Answers 200 when there is nothing left to do (sent now, sent already, turned
 * off), and 500 when the digest should have gone out and did not, so the
 * caller's own failure path speaks up and the backstop tries again.
 *
 * By hand:
 *   curl -H "Authorization: Bearer $CRON_SECRET" \
 *     https://library.ptec.edu.kh/api/cron/security-digest
 */
export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    console.error("[/api/cron/security-digest] CRON_SECRET is not configured");
    return NextResponse.json({ error: "Cron not configured" }, { status: 500, headers });
  }

  if (!verifyBearer(request.headers.get("authorization"), secret)) {
    logSecurityEvent({ type: "cron_auth_failed", where: "/api/cron/security-digest" });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  }

  try {
    const outcome = await runSecurityDigest();
    const failed = !outcome.sent && outcome.reason === "delivery_failed";
    return NextResponse.json({ ok: !failed, ...outcome }, { status: failed ? 500 : 200, headers });
  } catch (e) {
    console.error("[/api/cron/security-digest] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false, error: "Security digest failed" }, { status: 500, headers });
  }
}
