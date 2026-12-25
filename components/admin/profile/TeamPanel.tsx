"use client";

import { useRef, useState, useTransition } from "react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { updateOwnTeamMember } from "@/app/actions/team-profile";
import { uploadToZima } from "@/app/actions/upload";
import { useToast } from "@/components/admin/kit";
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  ButtonBusy,
  Field,
  FIELD_GRID_CLASS,
  FormSection,
  FormSelect,
  StickyActionBar,
  UnsavedPill,
  useDirtyGuard,
} from "@/components/admin/kit/form";
import { MAX_PICTURE, type PanelProps, type TeamMemberData, type TeamSectionData } from "./types";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const FIELDS = [
  "name_km", "name_en", "position_km", "position_en", "section_id",
  "education", "years_experience", "phone", "bio_km", "bio_en",
];

export default function TeamPanel({
  member,
  sections,
  onError,
}: PanelProps & { member: TeamMemberData; sections: TeamSectionData[] }) {
  const t = useTranslations("adminProfile");
  const locale = useLocale();
  const toast = useToast();
  const photoRef = useRef<HTMLInputElement>(null);
  const [, start] = useTransition();
  const [phase, setPhase] = useState<"idle" | "uploading" | "saving">("idle");
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(member.photo_url);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState(member.photo_url ?? "");
  const [photoError, setPhotoError] = useState<string>();
  const busy = phase !== "idle";
  useDirtyGuard(dirty);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // So that picking the same file again after "Remove" is still a change.
    e.target.value = "";
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setPhotoError(t("team.photoType"));
    if (file.size > MAX_PICTURE) return setPhotoError(t("picture.tooBig"));
    setPhotoError(undefined);
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
    setDirty(true);
  }

  function remove() {
    setPhoto(null);
    setPreview(null);
    setPhotoUrl("");
    setPhotoError(undefined);
    setDirty(true);
  }

  function fail(message: string) {
    setPhase("idle");
    setError(message);
    onError(true);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const raw = new FormData(e.currentTarget);
    setError(null);
    onError(false);
    if (!String(raw.get("name_km") ?? "").trim()) return fail(t("team.needNameKm"));
    if (!String(raw.get("name_en") ?? "").trim()) return fail(t("team.needNameEn"));

    let url = photoUrl;
    if (photo) {
      setPhase("uploading");
      try {
        const data = new FormData();
        data.append("file", photo);
        const res = await uploadToZima(data, "team");
        if ("error" in res) throw new Error(res.error);
        url = res.publicUrl;
        setPhotoUrl(url);
        setPhoto(null);
      } catch (err) {
        return fail(err instanceof Error ? err.message : t("team.uploadFailed"));
      }
    }

    setPhase("saving");
    const payload = new FormData();
    for (const f of FIELDS) payload.set(f, String(raw.get(f) ?? ""));
    payload.set("photo_url", url);

    start(async () => {
      const res = await updateOwnTeamMember(payload);
      if (res?.error) return fail(res.error);
      setPhase("idle");
      setDirty(false);
      toast.success(t("team.saved"));
    });
  }

  return (
    <form onSubmit={submit} onChange={() => setDirty(true)} className="af-main">
      <div className="af-panel adm-panel">
        {error && <div role="alert" className="af-note af-note--bad me-note">{error}</div>}
        <div className="me-intro">
          <h2>{t("team.title")}</h2>
          <p>{t("team.hint")}</p>
        </div>

        <FormSection title={t("team.photo")} description={t("team.photoHint")}>
          <div className="me-picture">
            {preview ? (
              <Image src={preview} alt="" width={88} height={88} className="me-face" unoptimized />
            ) : (
              <span className="me-face" aria-hidden="true">{member.name_en.trim().charAt(0).toUpperCase()}</span>
            )}
            <div>
              <input
                ref={photoRef}
                type="file"
                accept={PHOTO_TYPES.join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-label={t("team.photo")}
                onChange={pick}
                disabled={busy}
              />
              <button type="button" className={BTN_SECONDARY} onClick={() => photoRef.current?.click()} disabled={busy}>
                {preview ? t("picture.change") : t("team.choosePhoto")}
              </button>
              {preview && (
                <button type="button" className={BTN_DANGER} onClick={remove} disabled={busy}>
                  {t("team.removePhoto")}
                </button>
              )}
              {photoError && <p role="alert" className="af-error">{photoError}</p>}
            </div>
          </div>
        </FormSection>

        <FormSection title={t("team.nameAndWork")}>
          <div className={FIELD_GRID_CLASS}>
            <Field label={t("team.nameKm")} required>
              {(p) => <input {...p} name="name_km" lang="km" defaultValue={member.name_km} disabled={busy} />}
            </Field>
            <Field label={t("team.nameEn")} required>
              {(p) => <input {...p} name="name_en" defaultValue={member.name_en} disabled={busy} />}
            </Field>
            <Field label={t("team.positionKm")}>
              {(p) => <input {...p} name="position_km" lang="km" defaultValue={member.position_km ?? ""} disabled={busy} />}
            </Field>
            <Field label={t("team.positionEn")}>
              {(p) => <input {...p} name="position_en" defaultValue={member.position_en ?? ""} disabled={busy} />}
            </Field>
            <FormSelect
              name="section_id"
              label={t("team.section")}
              defaultValue={member.section_id ?? ""}
              disabled={busy}
              onChange={() => setDirty(true)}
              options={[
                { value: "", label: t("team.noSection") },
                ...sections.map((s) => ({ value: s.id, label: locale === "km" ? s.name_km : s.name_en })),
              ]}
            />
            <Field label={t("team.phone")}>
              {(p) => <input {...p} name="phone" type="tel" defaultValue={member.phone ?? ""} disabled={busy} />}
            </Field>
            <Field label={t("team.education")}>
              {(p) => <input {...p} name="education" defaultValue={member.education ?? ""} disabled={busy} />}
            </Field>
            <Field label={t("team.experience")} hint={t("team.experienceHint")}>
              {(p) => <input {...p} name="years_experience" defaultValue={member.years_experience ?? ""} disabled={busy} />}
            </Field>
          </div>
        </FormSection>

        <FormSection title={t("team.about")} description={t("team.aboutHint")}>
          <div className={FIELD_GRID_CLASS}>
            <Field label={t("team.bioKm")}>
              {(p) => <textarea {...p} name="bio_km" lang="km" rows={5} defaultValue={member.bio_km ?? ""} disabled={busy} />}
            </Field>
            <Field label={t("team.bioEn")}>
              {(p) => <textarea {...p} name="bio_en" rows={5} defaultValue={member.bio_en ?? ""} disabled={busy} />}
            </Field>
          </div>
        </FormSection>
      </div>

      <StickyActionBar status={dirty ? <UnsavedPill label={t("unsaved")} /> : <span>{t("nothingToSave")}</span>}>
        <button type="submit" disabled={busy || !dirty} className={BTN_PRIMARY}>
          {busy ? <ButtonBusy label={phase === "uploading" ? t("team.uploading") : t("saving")} /> : t("team.save")}
        </button>
      </StickyActionBar>
    </form>
  );
}
