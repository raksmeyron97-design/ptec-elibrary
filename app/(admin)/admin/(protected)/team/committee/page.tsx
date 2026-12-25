import { getTranslations } from "next-intl/server";
import "@/app/admin-form.css";
import { createServiceClient } from "@/lib/supabase/server";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { loadTeamCounts } from "../_components/counts";
import CommitteeClient from "./_components/CommitteeClient";
import type {
  CommitteeCandidate,
  CommitteeMemberRow,
  CommitteeSectionRow,
} from "./actions";

/**
 * Library Committee management.
 *
 * READ opens the roster and its health counts — who is seated, who is still a
 * draft, which groupings exist — which is what an editor checks before asking
 * someone to fix them. Seating, editing, ordering, publishing and removing are
 * `users: write`, checked per action in ./actions.ts.
 *
 * The seat rows and the person rows are fetched SEPARATELY and joined here
 * rather than through a PostgREST embed. Two reads of a few dozen rows each is
 * cheaper than it looks, and the second one is the candidate list the "add"
 * dialog needs anyway — an embed would have meant fetching the people twice.
 */
export default async function CommitteePage() {
  await requireRouteAccess("team.committee");

  const supabase = createServiceClient();

  const [t, counts, { data: seatRows, error }, { data: sectionRows }, { data: peopleRows }] =
    await Promise.all([
      getTranslations("adminTeam"),
      loadTeamCounts(supabase),
      supabase
        .from("committee_members")
        .select("*")
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("committee_sections")
        .select("*")
        .order("display_order", { ascending: true }),
      supabase
        .from("team_members")
        .select(
          "id,name_km,name_en,position_km,position_en,photo_url,photo_alt,slug,is_published",
        )
        .order("display_order", { ascending: true })
        .order("name_en", { ascending: true }),
    ]);

  type PersonRow = NonNullable<CommitteeMemberRow["person"]>;
  const people = (peopleRows ?? []) as PersonRow[];
  const byId = new Map(people.map((p) => [p.id, p]));

  const sections = (sectionRows ?? []) as CommitteeSectionRow[];
  const seats: CommitteeMemberRow[] = (
    (seatRows ?? []) as Omit<CommitteeMemberRow, "person">[]
  ).map((seat) => ({ ...seat, person: byId.get(seat.team_member_id) ?? null }));

  const seated = new Set(seats.map((s) => s.team_member_id));
  const candidates: CommitteeCandidate[] = people.map((p) => ({
    id: p.id,
    name_km: p.name_km,
    name_en: p.name_en,
    position_km: p.position_km,
    position_en: p.position_en,
    photo_url: p.photo_url,
    photo_alt: p.photo_alt,
    is_published: p.is_published,
    onCommittee: seated.has(p.id),
  }));

  // The table arrived with migration 0150; say so instead of a database code.
  const missingTable = /^(42P01|PGRST205)$/.test(error?.code ?? "");

  return (
    <CommitteeClient
      seats={seats}
      sections={sections}
      candidates={candidates}
      counts={counts}
      loadError={error ? (missingTable ? t("committee.missingTable") : error.message) : null}
    />
  );
}
