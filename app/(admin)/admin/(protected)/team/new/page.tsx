import { getTranslations } from "next-intl/server";
import { getTeamSections, getAllProfiles } from "../actions";
import TeamForm from "../_components/TeamForm";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export default async function NewTeamMemberPage() {
  await requireRouteAccess("team.create");

  const [t, sections, profiles] = await Promise.all([
    getTranslations("adminTeam.form"),
    getTeamSections(),
    getAllProfiles(),
  ]);

  return (
    <TeamForm
      sections={sections}
      profiles={profiles}
      pageTitle={t("newTitle")}
      pageDescription={t("newDescription")}
    />
  );
}
