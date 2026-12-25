"use client";

import { useRef } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import StoragePicker from "@/components/admin/storage/StoragePicker";
import {
  BTN_DANGER,
  BTN_SECONDARY,
  Field,
  FIELD_FULL_CLASS,
  FIELD_GRID_CLASS,
  FormSection,
  FormSelect,
  Switch,
} from "@/components/admin/kit/form";
import type { StorageFile } from "@/lib/types/storage";
import type { TeamSection } from "../actions";
import { BIO_RECOMMENDED, SHORT_BIO_MAX, type FieldErrors, type FormState, type SetField } from "./member-form";
import { initials, useNames } from "./parts";

/* The first four tabs of the member form: what readers see about the person. */

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_EXTENSIONS = ["jpg", "jpeg", "png", "webp"];

type PanelProps = {
  form: FormState;
  set: SetField;
  busy: boolean;
  errors: FieldErrors;
  onLeave: (field: keyof FormState, goingTo: Element | null) => void;
};

export function IdentityPanel({
  form,
  set,
  busy,
  errors,
  onLeave,
  photo,
  onPhotoFile,
  onPhotoStored,
  onPhotoRemove,
}: PanelProps & {
  photo: string | null;
  onPhotoFile: (file: File) => void;
  onPhotoStored: (file: StorageFile) => void;
  onPhotoRemove: () => void;
}) {
  const t = useTranslations("adminTeam.form");
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <FormSection title={t("names")}>
        <div className={FIELD_GRID_CLASS}>
          <Field label={t("nameKm")} required htmlFor="field-name_km" error={errors.name_km && t(`errors.${errors.name_km}`)}>
            {(p) => (
              <input {...p} lang="km" value={form.name_km} onChange={(e) => set("name_km", e.target.value)} onBlur={(e) => onLeave("name_km", e.relatedTarget)} disabled={busy} />
            )}
          </Field>
          <Field label={t("nameEn")} required htmlFor="field-name_en" error={errors.name_en && t(`errors.${errors.name_en}`)}>
            {(p) => (
              <input {...p} value={form.name_en} onChange={(e) => set("name_en", e.target.value)} onBlur={(e) => onLeave("name_en", e.relatedTarget)} disabled={busy} />
            )}
          </Field>
        </div>
      </FormSection>

      <FormSection title={t("photo")} description={t("photoHint")}>
        <div className="me-picture">
          {photo ? (
            <Image src={photo} alt={t("photoPreview")} width={88} height={104} className="team-photo team-photo--large" unoptimized />
          ) : (
            <span className="team-photo team-photo--large" aria-hidden="true">{initials(form.name_en)}</span>
          )}
          <div>
            <input
              ref={fileRef}
              type="file"
              accept={PHOTO_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-label={t("photo")}
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                // So that the same file can be picked again after "Remove".
                e.target.value = "";
                if (file) onPhotoFile(file);
              }}
            />
            <button type="button" className={BTN_SECONDARY} onClick={() => fileRef.current?.click()} disabled={busy}>
              {t("photoUpload")}
            </button>
            <StoragePicker
              folder="team"
              acceptExtensions={PHOTO_EXTENSIONS}
              onSelect={onPhotoStored}
              triggerClassName={BTN_SECONDARY}
              triggerLabel={t("photoStored")}
            />
            {photo && (
              <button type="button" className={BTN_DANGER} onClick={onPhotoRemove} disabled={busy}>{t("photoRemove")}</button>
            )}
          </div>
        </div>
        <Field label={t("photoAlt")} hint={t("photoAltHint")} htmlFor="field-photo_alt">
          {(p) => <input {...p} value={form.photo_alt} onChange={(e) => set("photo_alt", e.target.value)} disabled={busy} />}
        </Field>
      </FormSection>
    </>
  );
}

export function RolePanel({ form, set, busy, errors, sections }: PanelProps & { sections: TeamSection[] }) {
  const t = useTranslations("adminTeam.form");
  const tTeam = useTranslations("adminTeam");
  const names = useNames();
  return (
    <>
      <FormSection title={t("position")} description={t("positionHint")}>
        <div className={FIELD_GRID_CLASS}>
          <Field label={t("positionKm")} htmlFor="field-position_km">
            {(p) => <input {...p} lang="km" value={form.position_km} onChange={(e) => set("position_km", e.target.value)} disabled={busy} />}
          </Field>
          <Field label={t("positionEn")} htmlFor="field-position_en" error={errors.position_en && t(`errors.${errors.position_en}`)}>
            {(p) => <input {...p} value={form.position_en} onChange={(e) => set("position_en", e.target.value)} disabled={busy} />}
          </Field>
          <FormSelect
            name=""
            htmlFor="field-section_id"
            className={FIELD_FULL_CLASS}
            label={t("section")}
            hint={t("sectionHint")}
            value={form.section_id}
            onChange={(v) => set("section_id", v)}
            disabled={busy}
            options={[{ value: "", label: tTeam("noSection") }, ...sections.map((s) => ({ value: s.id, label: names(s).main }))]}
          />
        </div>
      </FormSection>
      <FormSection title={t("keyContact")}>
        <Switch
          checked={form.is_featured}
          onChange={(v) => set("is_featured", v)}
          disabled={busy}
          label={t("featured")}
          description={t("featuredHint")}
        />
      </FormSection>
    </>
  );
}

function Length({ value, max }: { value: string; max: number }) {
  return (
    <span className="ppl-quiet team-length" data-over={value.length > max || undefined}>
      {value.length}/{max}
    </span>
  );
}

export function ProfilePanel({ form, set, busy }: PanelProps) {
  const t = useTranslations("adminTeam.form");
  const area = (key: "short_bio_km" | "short_bio_en" | "responsibilities_km" | "responsibilities_en", label: string, hint?: string) => (
    <Field
      label={label}
      hint={hint}
      htmlFor={`field-${key}`}
      labelSuffix={key.startsWith("short") && <Length value={form[key]} max={SHORT_BIO_MAX} />}
    >
      {(p) => (
        <textarea
          {...p}
          lang={key.endsWith("km") ? "km" : undefined}
          rows={key.startsWith("short") ? 3 : 5}
          maxLength={key.startsWith("short") ? SHORT_BIO_MAX : undefined}
          value={form[key]}
          onChange={(e) => set(key, e.target.value)}
          disabled={busy}
        />
      )}
    </Field>
  );
  const line = (key: "education" | "years_experience" | "working_hours", label: string, hint: string) => (
    <Field label={label} hint={hint} htmlFor={`field-${key}`}>
      {(p) => <input {...p} value={form[key]} onChange={(e) => set(key, e.target.value)} disabled={busy} />}
    </Field>
  );
  return (
    <>
      <FormSection title={t("summary")} description={t("summaryHint")}>
        <div className={FIELD_GRID_CLASS}>
          {area("short_bio_km", t("summaryKm"))}
          {area("short_bio_en", t("summaryEn"))}
        </div>
      </FormSection>
      <FormSection title={t("work")} description={t("workHint")}>
        <div className={FIELD_GRID_CLASS}>
          {area("responsibilities_km", t("workKm"), t("onePerLine"))}
          {area("responsibilities_en", t("workEn"), t("onePerLine"))}
        </div>
      </FormSection>
      <FormSection title={t("details")}>
        <div className={FIELD_GRID_CLASS}>
          {line("education", t("education"), t("educationHint"))}
          {line("years_experience", t("experience"), t("experienceHint"))}
          {line("working_hours", t("hours"), t("hoursHint"))}
          <Field label={t("languages")} hint={t("languagesHint")} htmlFor="field-languages">
            {(p) => <textarea {...p} rows={2} value={form.languages} onChange={(e) => set("languages", e.target.value)} disabled={busy} />}
          </Field>
        </div>
      </FormSection>
    </>
  );
}

export function BioPanel({ form, set, busy }: PanelProps) {
  const t = useTranslations("adminTeam.form");
  const tooLong = form.bio_km.length > BIO_RECOMMENDED || form.bio_en.length > BIO_RECOMMENDED;
  return (
    <FormSection title={t("bio")} description={t("bioHint")}>
      <div className={FIELD_GRID_CLASS}>
        <Field label={t("bioKm")} htmlFor="field-bio_km" labelSuffix={<Length value={form.bio_km} max={BIO_RECOMMENDED} />}>
          {(p) => <textarea {...p} lang="km" rows={9} value={form.bio_km} onChange={(e) => set("bio_km", e.target.value)} disabled={busy} />}
        </Field>
        <Field label={t("bioEn")} htmlFor="field-bio_en" labelSuffix={<Length value={form.bio_en} max={BIO_RECOMMENDED} />}>
          {(p) => <textarea {...p} rows={9} value={form.bio_en} onChange={(e) => set("bio_en", e.target.value)} disabled={busy} />}
        </Field>
      </div>
      {tooLong && <div className="af-note af-note--wait">{t("bioLong")}</div>}
    </FormSection>
  );
}
