import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { institutionalAccessEnabled } from "@/lib/institutional/flag";
import { getMyMembership } from "@/lib/institutional/membership-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/me/institutional-membership — the signed-in reader's own PTEC
 * membership standing, for the dashboard panel (Institutional Book Access,
 * Phase 2).
 *
 * Takes NO id: the reader comes from the verified session, so nobody can ask
 * about someone else. `private, no-store` — personal, and a standing can
 * change between two requests (approval, suspension, expiry). 404 while
 * INSTITUTIONAL_ACCESS is off, so the surface does not exist until it is on.
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store, max-age=0" };
  if (!institutionalAccessEnabled()) return NextResponse.json({ state: "off" }, { status: 404, headers });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ state: "unavailable" }, { status: 401, headers });
  return NextResponse.json(await getMyMembership(user), { headers });
}
