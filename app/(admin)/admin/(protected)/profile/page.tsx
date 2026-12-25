import { createClient, createServiceClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import AdminProfileClient from "@/components/admin/AdminProfileClient";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { TeamMemberData, TeamSectionData } from "@/components/admin/AdminProfileClient";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { resolveAvatarUrl, resolveFullName } from "@/lib/auth/oauth-avatar";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminProfile");
  return { title: t("metaTitle") };
}

export default async function AdminProfilePage() {
  const { role } = await requireRouteAccess("profile");

  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/admin/login");

  const supabaseService = createServiceClient();

  const [{ data: profile }, { data: teamMemberRaw }, { data: sectionsRaw }] =
    await Promise.all([
      supabaseService
        .from("profiles")
        .select("full_name, avatar_url")
        .eq("id", user.id)
        .single(),
      supabaseService
        .from("team_members")
        .select("id, name_km, name_en, position_km, position_en, section_id, education, years_experience, phone, bio_km, bio_en, photo_url, slug, is_published")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabaseService
        .from("team_sections")
        .select("id, name_km, name_en")
        .order("display_order", { ascending: true })
        .order("id", { ascending: true }),
    ]);

  const teamMember: TeamMemberData | null = teamMemberRaw
    ? {
        id:               teamMemberRaw.id,
        name_km:          teamMemberRaw.name_km,
        name_en:          teamMemberRaw.name_en,
        position_km:      teamMemberRaw.position_km ?? null,
        position_en:      teamMemberRaw.position_en ?? null,
        section_id:       teamMemberRaw.section_id ?? null,
        education:        teamMemberRaw.education ?? null,
        years_experience: teamMemberRaw.years_experience ?? null,
        phone:            teamMemberRaw.phone ?? null,
        bio_km:           teamMemberRaw.bio_km ?? null,
        bio_en:           teamMemberRaw.bio_en ?? null,
        photo_url:        teamMemberRaw.photo_url ?? null,
      }
    : null;

  const sections: TeamSectionData[] = (sectionsRaw ?? []).map((s) => ({
    id:      s.id,
    name_km: s.name_km,
    name_en: s.name_en,
  }));

  const publicHref =
    teamMemberRaw?.is_published && teamMemberRaw.slug
      ? `/about/team/${encodeURIComponent(teamMemberRaw.slug)}`
      : null;

  return (
    <AdminProfileClient
      user={{
        id: user.id,
        email: user.email ?? "",
        full_name: resolveFullName(profile?.full_name, user.user_metadata),
        avatar_url: resolveAvatarUrl(profile?.avatar_url, user.user_metadata),
      }}
      role={role}
      teamMember={teamMember}
      sections={sections}
      publicHref={publicHref}
    />
  );
}
