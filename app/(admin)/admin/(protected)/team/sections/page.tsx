import { createServiceClient } from "@/lib/supabase/server";
import "@/app/admin-form.css";
import SectionsClient from "./_components/SectionsClient";
import { loadTeamCounts } from "../_components/counts";
import type { TeamSection } from "../actions";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export default async function TeamSectionsPage() {
  await requireRouteAccess("team.sections");

  const supabase = createServiceClient();

  const [counts, { data: sectionsRaw }, { data: membersRaw }] = await Promise.all([
    loadTeamCounts(supabase),
    supabase
      .from("team_sections")
      .select("*")
      .order("display_order", { ascending: true })
      .order("id", { ascending: true }),
    supabase.from("team_members").select("section_id"),
  ]);

  const sections = (sectionsRaw ?? []) as TeamSection[];

  const memberCounts: Record<string, number> = {};
  for (const m of membersRaw ?? []) {
    if (m.section_id) {
      memberCounts[m.section_id] = (memberCounts[m.section_id] ?? 0) + 1;
    }
  }

  return <SectionsClient sections={sections} memberCounts={memberCounts} counts={counts} />;
}
