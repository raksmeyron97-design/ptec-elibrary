import type { ProfileOption, TeamMemberRow, TeamSection } from "../actions";
import type { PublicTeamMember } from "@/lib/team/public";

/* The values of the member form, and what is made of them. */

export const SHORT_BIO_MAX = 300;
export const BIO_RECOMMENDED = 600;

export const TABS = ["identity", "role", "profile", "bio", "contact", "account", "publishing"] as const;
export type TabKey = (typeof TABS)[number];

export type FormState = {
  name_km: string;
  name_en: string;
  photo_alt: string;
  position_km: string;
  position_en: string;
  section_id: string;
  education: string;
  years_experience: string;
  short_bio_km: string;
  short_bio_en: string;
  bio_km: string;
  bio_en: string;
  responsibilities_km: string;
  responsibilities_en: string;
  languages: string;
  working_hours: string;
  phone: string;
  show_phone_publicly: boolean;
  show_email_publicly: boolean;
  user_id: string;
  display_order: string;
  is_featured: boolean;
  is_published: boolean;
};

/** What is wrong with a field, as a key of `adminTeam.form.errors`. */
export type FieldErrorKey = "nameKm" | "nameEn" | "order" | "position";
export type FieldErrors = Partial<Record<keyof FormState, FieldErrorKey>>;

/** The tab a checked field is on, for the dot on the tab and for focus. */
export const FIELD_TAB: Partial<Record<keyof FormState, TabKey>> = {
  name_km: "identity",
  name_en: "identity",
  position_en: "role",
  display_order: "publishing",
};

export type SetField = <K extends keyof FormState>(key: K, value: FormState[K]) => void;

export function initialState(initial?: TeamMemberRow): FormState {
  return {
    name_km: initial?.name_km ?? "",
    name_en: initial?.name_en ?? "",
    photo_alt: initial?.photo_alt ?? "",
    position_km: initial?.position_km ?? "",
    position_en: initial?.position_en ?? "",
    section_id: initial?.section_id ?? "",
    education: initial?.education ?? "",
    years_experience: initial?.years_experience ?? "",
    short_bio_km: initial?.short_bio_km ?? "",
    short_bio_en: initial?.short_bio_en ?? "",
    bio_km: initial?.bio_km ?? "",
    bio_en: initial?.bio_en ?? "",
    responsibilities_km: (initial?.responsibilities_km ?? []).join("\n"),
    responsibilities_en: (initial?.responsibilities_en ?? []).join("\n"),
    languages: (initial?.languages ?? []).join("\n"),
    working_hours: initial?.working_hours ?? "",
    phone: initial?.phone ?? "",
    show_phone_publicly: initial?.show_phone_publicly ?? false,
    show_email_publicly: initial?.show_email_publicly ?? true,
    user_id: initial?.user_id ?? "",
    display_order: String(initial?.display_order ?? 0),
    is_featured: initial?.is_featured ?? false,
    is_published: initial?.is_published ?? false,
  };
}

/** One field on its own, as it is left. */
export function checkField(form: FormState, field: keyof FormState): FieldErrorKey | undefined {
  if (field === "name_km" && !form.name_km.trim()) return "nameKm";
  if (field === "name_en" && !form.name_en.trim()) return "nameEn";
  if (field === "display_order") {
    const order = Number(form.display_order);
    if (!Number.isFinite(order) || order < 0) return "order";
  }
  return undefined;
}

export function validate(form: FormState, publishing: boolean): FieldErrors {
  const errors: FieldErrors = {};
  for (const field of ["name_km", "name_en", "display_order"] as const) {
    const problem = checkField(form, field);
    if (problem) errors[field] = problem;
  }
  if (publishing && !form.position_km.trim() && !form.position_en.trim()) errors.position_en = "position";
  return errors;
}

const TEXT_FIELDS = [
  "name_km", "name_en", "photo_alt", "position_km", "position_en", "section_id",
  "education", "years_experience", "short_bio_km", "short_bio_en", "bio_km", "bio_en",
  "responsibilities_km", "responsibilities_en", "languages", "working_hours",
  "phone", "user_id", "display_order",
] as const satisfies readonly (keyof FormState)[];

/** What the server action receives. */
export function toPayload(form: FormState, photoUrl: string, publish: boolean): FormData {
  const payload = new FormData();
  for (const f of TEXT_FIELDS) payload.set(f, String(form[f]));
  payload.set("photo_url", photoUrl);
  payload.set("is_published", String(publish));
  payload.set("is_featured", String(form.is_featured));
  payload.set("show_phone_publicly", String(form.show_phone_publicly));
  payload.set("show_email_publicly", String(form.show_email_publicly));
  return payload;
}

/** Which tabs have what they are there for. */
export function tabsFilled(form: FormState): Record<TabKey, boolean> {
  return {
    identity: !!form.name_km && !!form.name_en,
    role: !!(form.position_km || form.position_en) && !!form.section_id,
    profile: !!(form.short_bio_km || form.short_bio_en || form.responsibilities_km || form.responsibilities_en),
    bio: !!(form.bio_km || form.bio_en),
    contact: true,
    account: !!form.user_id,
    publishing: true,
  };
}

const lines = (text: string) => text.split("\n").map((s) => s.trim()).filter(Boolean);

/** The member as the public card would show them now. */
export function previewOf(
  form: FormState,
  {
    initial,
    photo,
    section,
    account,
  }: {
    initial?: TeamMemberRow;
    photo: string | null;
    section: TeamSection | null;
    account: ProfileOption | null;
  },
): PublicTeamMember {
  return {
    id: initial?.id ?? "preview",
    slug: initial?.slug ?? null,
    // Nothing is saved yet, so there is no real edit time to show.
    updated_at: null,
    name_km: form.name_km,
    name_en: form.name_en,
    position_km: form.position_km || null,
    position_en: form.position_en || null,
    education: form.education || null,
    years_experience: form.years_experience || null,
    photo_url: photo,
    photo_alt: form.photo_alt || null,
    short_bio_km: form.short_bio_km || null,
    short_bio_en: form.short_bio_en || null,
    bio_km: form.bio_km || null,
    bio_en: form.bio_en || null,
    responsibilities_km: lines(form.responsibilities_km),
    responsibilities_en: lines(form.responsibilities_en),
    languages: lines(form.languages),
    working_hours: form.working_hours || null,
    is_featured: form.is_featured,
    display_order: Number(form.display_order) || 0,
    section_id: form.section_id || null,
    section_name_km: section?.name_km ?? null,
    section_name_en: section?.name_en ?? null,
    phone: form.show_phone_publicly && form.phone ? form.phone : null,
    email: form.show_email_publicly && account ? account.email : null,
  };
}
