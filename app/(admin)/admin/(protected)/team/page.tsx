import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import "@/app/admin-form.css";
import { createServiceClient } from "@/lib/supabase/server";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { Figures } from "@/components/admin/users/parts";
import { BTN_PRIMARY } from "@/components/admin/kit/form/styles";
import TeamClient from "./_components/TeamClient";
import { TeamHeader, TeamTabs } from "./_components/TeamHeader";
import { loadTeamCounts } from "./_components/counts";
import { missingTexts } from "./_components/member-filters";
import type { TeamMemberRow, TeamSection } from "./actions";

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string }>;
}) {
  /* READ opens the list and its figures (public, drafts, what is missing),
     which is what an editor checks before asking someone to fix them. Adding,
     editing, reordering and removing members are `users: write`, as are the
     sections. */
  const { can } = await requireRouteAccess("team.manage");
  const canCreate = can("team.create");

  const { created } = await searchParams;
  const supabase = createServiceClient();

  const [t, counts, { data: membersRaw, error }, { data: sectionsRaw }] = await Promise.all([
    getTranslations("adminTeam"),
    loadTeamCounts(supabase),
    supabase
      .from("team_members_with_email")
      .select("*")
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("team_sections")
      .select("*")
      .order("display_order", { ascending: true })
      .order("id", { ascending: true }),
  ]);

  const members = (membersRaw ?? []) as TeamMemberRow[];
  const sections = (sectionsRaw ?? []) as TeamSection[];
  const shown = members.filter((m) => m.is_published).length;

  return (
    <div className="ppl adm-page">
      <TeamHeader publicHref="/about/team">
        {canCreate && (
          <Link href="/admin/team/new" className={BTN_PRIMARY}>
            <UserPlus size={17} aria-hidden="true" />
            {t("add")}
          </Link>
        )}
      </TeamHeader>
      <Figures
        label={t("figures.label")}
        items={[
          { key: "all", value: members.length, label: t("figures.members"), note: t("figures.sections", { count: sections.length }) },
          { key: "public", value: shown, label: t("figures.public"), note: t("figures.drafts", { count: members.length - shown }) },
          { key: "photo", value: members.filter((m) => !m.photo_url).length, label: t("figures.noPhoto"), note: t("figures.noPhotoNote") },
          { key: "gaps", value: members.filter((m) => missingTexts(m).length > 0).length, label: t("figures.gaps"), note: t("figures.gapsNote") },
        ]}
      />
      <TeamTabs current="members" counts={{ ...counts, members: members.length, sections: sections.length }} />

      {created && (
        <div role="status" className="af-note af-note--ok team-error">
          {t("created", { name: created })}{" "}
          {/* The person exists once. If they were added to sit on the committee,
              this is the way to the seat, not a second place to type a name. */}
          <Link href="/admin/team/committee" className="adm-link">{t("createdNext")}</Link>
        </div>
      )}

      {error ? (
        <div role="alert" className="af-note af-note--bad team-error">
          <div className="af-note-title">{t("loadFailed")}</div>
          <div>{error.message}</div>
        </div>
      ) : (
        <TeamClient members={members} sections={sections} />
      )}
    </div>
  );
}
