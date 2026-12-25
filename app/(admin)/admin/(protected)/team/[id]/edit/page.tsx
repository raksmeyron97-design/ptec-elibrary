import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createServiceClient } from "@/lib/supabase/server";
import TeamForm from "../../_components/TeamForm";
import { getTeamSections, getAllProfiles } from "../../actions";
import type { TeamMemberRow } from "../../actions";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export default async function EditTeamMemberPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRouteAccess("team.edit");

  const { id } = await params;
  const supabase = createServiceClient();

  const [t, { data }, sections, profiles] = await Promise.all([
    getTranslations("adminTeam.form"),
    supabase
      .from("team_members_with_email")
      .select("*")
      .eq("id", id)
      .single(),
    getTeamSections(),
    getAllProfiles(),
  ]);

  if (!data) notFound();

  const member = data as TeamMemberRow;

  return (
    <TeamForm
      initial={member}
      sections={sections}
      profiles={profiles}
      pageTitle={member.name_en?.trim() || member.name_km?.trim() || t("editTitle")}
      pageDescription={t("editDescription")}
    />
  );
}
