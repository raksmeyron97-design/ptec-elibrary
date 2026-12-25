import type { TeamMemberRow } from "../actions";

export type StatusFilter = "all" | "published" | "draft";
export type GapFilter = "all" | "no-photo" | "no-bio" | "no-en" | "no-km";
export type SortKey = "order" | "name" | "updated" | "section";

export type MemberFilters = {
  query: string;
  /** A section's id, "all", or "unsectioned". */
  section: string;
  status: StatusFilter;
  gap: GapFilter;
  sort: SortKey;
};

export const NO_FILTERS: MemberFilters = {
  query: "",
  section: "all",
  status: "all",
  gap: "all",
  sort: "order",
};

export function matchesGap(m: TeamMemberRow, gap: GapFilter): boolean {
  switch (gap) {
    case "no-photo": return !m.photo_url;
    case "no-bio":   return !m.bio_km && !m.bio_en && !m.short_bio_km && !m.short_bio_en;
    case "no-en":    return !m.position_en || (!m.bio_en && !!m.bio_km);
    case "no-km":    return !m.position_km || (!m.bio_km && !!m.bio_en);
    default:         return true;
  }
}

/** What a profile still lacks. A missing photo is seen beside the name. */
export function missingTexts(m: TeamMemberRow): Exclude<GapFilter, "all" | "no-photo">[] {
  return (["no-bio", "no-en", "no-km"] as const).filter((gap) => matchesGap(m, gap));
}

export function isFiltering(f: MemberFilters): boolean {
  return f.query.trim() !== "" || f.section !== "all" || f.status !== "all" || f.gap !== "all";
}

export function filterMembers(list: TeamMemberRow[], f: MemberFilters): TeamMemberRow[] {
  const q = f.query.trim().toLowerCase();
  const result = list.filter((m) => {
    if (f.status === "published" && !m.is_published) return false;
    if (f.status === "draft" && m.is_published) return false;
    if (f.section === "unsectioned" && m.section_id) return false;
    if (f.section !== "all" && f.section !== "unsectioned" && m.section_id !== f.section) return false;
    if (!matchesGap(m, f.gap)) return false;
    if (!q) return true;
    return [m.name_en, m.name_km, m.position_en, m.position_km, m.user_email, m.section_name_en, m.section_name_km]
      .some((v) => v?.toLowerCase().includes(q));
  });

  if (f.sort === "name") return result.sort((a, b) => a.name_en.localeCompare(b.name_en));
  if (f.sort === "updated") {
    return result.sort((a, b) => (b.updated_at ?? b.created_at).localeCompare(a.updated_at ?? a.created_at));
  }
  if (f.sort === "section") {
    return result.sort((a, b) => (a.section_name_en ?? "￿").localeCompare(b.section_name_en ?? "￿"));
  }
  return result;
}
