/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { blockedResponse } from "@/lib/security/blocked-response";
import { clientIp } from "@/lib/client-ip";

function getClientIP(req: NextRequest): string {
  return clientIp(req.headers);
}

export async function GET(req: NextRequest) {
  const ip = getClientIP(req);
  const limit = await rateLimit(ip, 30, 60000, { client: { headers: req.headers, where: "/api/departments/trending" } }); // Max 30 requests per minute
  const blocked = blockedResponse(limit);
  if (blocked) return blocked;
  if (!limit.success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from("books")
      .select("departments!inner(name)")
      .eq("is_published", true);

    const seen = new Set<string>();
    for (const row of data ?? []) {
      const dept = (row.departments as any)?.name;
      if (dept) seen.add(dept);
    }
    const result = [...seen].sort((a, b) => a.localeCompare(b)).slice(0, 8);

    if (result.length === 0) {
      return NextResponse.json(["Pedagogy", "Mathematics", "Science", "History"]);
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Error fetching trending departments:", error);
    return NextResponse.json(["Pedagogy", "Mathematics", "Science", "History"]);
  }
}
