export type TeamMemberData = {
  id: string;
  name_km: string;
  name_en: string;
  position_km: string | null;
  position_en: string | null;
  section_id: string | null;
  education: string | null;
  years_experience: string | null;
  phone: string | null;
  bio_km: string | null;
  bio_en: string | null;
  photo_url: string | null;
};

export type TeamSectionData = {
  id: string;
  name_km: string;
  name_en: string;
};

/** Both pictures on this page have the same limit. */
export const MAX_PICTURE = 5 * 1024 * 1024;

export type PanelProps = {
  /** Tells the tab above that the last save here was refused. */
  onError: (failed: boolean) => void;
};
