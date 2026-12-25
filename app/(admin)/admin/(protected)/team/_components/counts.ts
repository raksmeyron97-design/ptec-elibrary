import type { createServiceClient } from "@/lib/supabase/server";

export type TeamCounts = { members: number; sections: number; committee: number };

/** The numbers beside the three tabs; each page already holds one of them. */
export async function loadTeamCounts(
  supabase: ReturnType<typeof createServiceClient>,
): Promise<TeamCounts> {
  const size = async (table: "team_members" | "team_sections" | "committee_members") => {
    const { count } = await supabase.from(table).select("id", { count: "exact", head: true });
    return count ?? 0;
  };
  const [members, sections, committee] = await Promise.all([
    size("team_members"),
    size("team_sections"),
    size("committee_members"),
  ]);
  return { members, sections, committee };
}
