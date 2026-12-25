"use client";

/**
 * One popup for both "add a photo" and "edit this photo". They are the same
 * form minus the file, and two components would let the alt-text rule differ
 * between them, the one field a screen-reader user depends on.
 */

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { ImagePlus } from "lucide-react";
import Popup from "@/components/admin/content/Popup";
import { useLastTarget } from "@/components/admin/ebooks/useReturnFocus";
import { BTN_PRIMARY, BTN_QUIET, ButtonBusy, FIELD_GRID_CLASS, Field, FormSelect } from "@/components/admin/kit/form";
import { PHOTO_CATEGORIES, type HomepagePhoto, type PhotoCategory } from "@/lib/types/homepage-photo";

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";
/** Mirrors MAX_IMAGE_UPLOAD_BYTES in lib/upload-content-guard.ts. Checked here
 *  only so an oversized file fails at once instead of after the upload. */
const MAX_BYTES = 25 * 1024 * 1024;
const CAPTION_MAX = 200;
const ALT_MAX = 300;
const FORM_ID = "homepage-photo-form";

export type PhotoFormValues = {
  file: File | null;
  caption_km: string;
  caption_en: string;
  alt_text_km: string;
  alt_text_en: string;
  category: PhotoCategory;
};

type Props = {
  busy: boolean;
  error: string | null;
  onSubmit: (values: PhotoFormValues) => void;
};

export default function PhotoFormModal({ target, onCancel, ...props }: Props & { target: { photo: HomepagePhoto | null } | null; onCancel: () => void }) {
  const t = useTranslations("adminHomepagePhotos");
  const shown = useLastTarget(target);
  // Every opening starts afresh, so nothing leaks from one photo into the next.
  const [opened, setOpened] = useState(0);
  const [wasOpen, setWasOpen] = useState(false);
  if (wasOpen !== (target !== null)) {
    setWasOpen(target !== null);
    if (target) setOpened(opened + 1);
  }
  const isEdit = Boolean(shown?.photo);

  return (
    <Popup
      open={target !== null}
      onClose={onCancel}
      busy={props.busy}
      title={isEdit ? t("editTitle") : t("addPhoto")}
      foot={
        <>
          <button type="button" className={BTN_QUIET} onClick={onCancel} disabled={props.busy}>{t("cancel")}</button>
          <button type="submit" form={FORM_ID} className={BTN_PRIMARY} disabled={props.busy}>
            {props.busy ? <ButtonBusy label={t("saving")} /> : isEdit ? t("saveChanges") : t("uploadAction")}
          </button>
        </>
      }
    >
      {shown && <PhotoFields key={opened} photo={shown.photo} {...props} />}
    </Popup>
  );
}

function PhotoFields({ photo, busy, error, onSubmit }: Props & { photo: HomepagePhoto | null }) {
  const t = useTranslations("adminHomepagePhotos");
  const [values, setValues] = useState<PhotoFormValues>({
    file: null,
    caption_km: photo?.caption_km ?? "",
    caption_en: photo?.caption_en ?? "",
    alt_text_km: photo?.alt_text_km ?? "",
    alt_text_en: photo?.alt_text_en ?? "",
    category: photo?.category ?? "general",
  });
  const [fileError, setFileError] = useState<string | null>(null);
  const [altMissing, setAltMissing] = useState(false);
  const patch = (next: Partial<PhotoFormValues>) => setValues((v) => ({ ...v, ...next }));

  const preview = useMemo(() => (values.file ? URL.createObjectURL(values.file) : null), [values.file]);
  // An object URL holds the whole file in memory until it is given back.
  useEffect(() => {
    if (!preview) return;
    return () => URL.revokeObjectURL(preview);
  }, [preview]);

  function acceptFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) return setFileError(t("errorTooLarge"));
    setFileError(null);
    patch({ file });
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const noFile = !photo && !values.file;
    const noAlt = !values.alt_text_km.trim() && !values.alt_text_en.trim();
    if (noFile) setFileError(t("errorNoFile"));
    setAltMissing(noAlt);
    if (!noFile && !noAlt) onSubmit(values);
  }

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate>
      {error && <p role="alert" className="af-note af-note--bad mb-5">{error}</p>}
      {photo ? (
        <div className="ct-picture">
          <Image src={photo.public_url} alt="" width={240} height={135} />
          <p className="ct-soft min-w-0 flex-1">{t("editFileNote")}</p>
        </div>
      ) : (
        <div>
          <input
            type="file"
            id="homepage-photo-file"
            accept={ACCEPT}
            aria-label={t("fileLabel")}
            className="af-file sr-only"
            disabled={busy}
            onChange={(e) => {
              acceptFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <label
            htmlFor="homepage-photo-file"
            className="af-drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              acceptFile(e.dataTransfer.files[0]);
            }}
          >
            {preview ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={preview} alt={t("previewAlt")} className="ct-shot-chosen" />
                <b>{t("chooseDifferent")}</b>
              </>
            ) : (
              <>
                <ImagePlus aria-hidden="true" />
                <b>{t("dropzoneTitle")}</b>
                <span>{t("dropzoneHint")}</span>
              </>
            )}
          </label>
          {fileError && <p role="alert" className="af-error">{fileError}</p>}
        </div>
      )}

      <div className={`${FIELD_GRID_CLASS} ct-rule`}>
        <Field label={t("altTextEn")} hint={t("altHint")} error={altMissing ? t("errorAltRequired") : undefined}>
          {(p) => <textarea {...p} rows={2} maxLength={ALT_MAX} value={values.alt_text_en} onChange={(e) => patch({ alt_text_en: e.target.value })} />}
        </Field>
        <Field label={t("altTextKm")}>
          {(p) => <textarea {...p} lang="km" rows={2} maxLength={ALT_MAX} value={values.alt_text_km} onChange={(e) => patch({ alt_text_km: e.target.value })} />}
        </Field>
        <Field label={t("captionEn")} hint={t("captionHint")}>
          {(p) => <input {...p} maxLength={CAPTION_MAX} value={values.caption_en} onChange={(e) => patch({ caption_en: e.target.value })} />}
        </Field>
        <Field label={t("captionKm")}>
          {(p) => <input {...p} lang="km" maxLength={CAPTION_MAX} value={values.caption_km} onChange={(e) => patch({ caption_km: e.target.value })} />}
        </Field>
        <FormSelect
          name=""
          label={t("category")}
          hint={t("categoryHint")}
          value={values.category}
          onChange={(v) => patch({ category: v as PhotoCategory })}
          options={PHOTO_CATEGORIES.map((c) => ({ value: c, label: t(`categories.${c}`) }))}
        />
      </div>
    </form>
  );
}
