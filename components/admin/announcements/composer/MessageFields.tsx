"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ImagePlus, RefreshCw, Trash2 } from "lucide-react";
import { uploadToZima } from "@/app/actions/upload";
import Segments from "@/components/admin/content/Segments";
import { FIELD_GRID_CLASS, Field, FormSelect } from "@/components/admin/kit/form";
import { Counter } from "@/components/admin/posts/SeoSettings";
import { ANNOUNCEMENT_TYPES, LIMITS, PRIORITIES } from "@/lib/admin/announcements/shared";
import type { AnnouncementInput, LocaleContent } from "@/lib/admin/announcements/validation";

/** Types the server's magic-byte guard accepts (lib/upload-content-guard.ts). */
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
/** Kept under next.config.ts's 6 MB Server Action body limit. */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type StepProps = {
  value: AnnouncementInput;
  onChange: (patch: Partial<AnnouncementInput>) => void;
  /** What is wrong with a field, once the admin has tried to go on. */
  errorOf: (field: string) => string | undefined;
};

/** First step: what the announcement says, in both languages. */
export default function MessageFields({ value, onChange, errorOf, lang, onLang, onUploading }: StepProps & { lang: "en" | "km"; onLang: (lang: "en" | "km") => void; onUploading: (busy: boolean) => void }) {
  const t = useTranslations("adminAnnouncements.composer.content");
  const tType = useTranslations("adminAnnouncements.type");
  const text = value.content[lang];
  const setText = (next: Partial<LocaleContent>) => onChange({ content: { ...value.content, [lang]: { ...text, ...next } } });
  const titleError = errorOf(`content.${lang}.title`);

  return (
    <>
      <div className="af-fields">
        <Field label={t("internalName")} required hint={t("internalNameHelp")} error={errorOf("internalName")}>
          {(p) => <input {...p} value={value.internalName} maxLength={LIMITS.internalName} placeholder={t("internalNamePlaceholder")} onChange={(e) => onChange({ internalName: e.target.value })} />}
        </Field>
        <div className={FIELD_GRID_CLASS}>
          <FormSelect name="" label={t("type")} value={value.type} onChange={(v) => onChange({ type: v as AnnouncementInput["type"] })} options={ANNOUNCEMENT_TYPES.map((type) => ({ value: type, label: tType(type) }))} />
          <div>
            <p className="af-label">{t("priority")}</p>
            <Segments label={t("priority")} value={value.priority} onChange={(priority) => onChange({ priority })} options={PRIORITIES.map((p) => ({ value: p, label: t(`priorityOption.${p}`) }))} />
            <p className="af-hint">{t(`priorityHelp.${value.priority}`)}</p>
          </div>
        </div>
      </div>

      <section className="ct-rule" aria-label={t("bilingualLegend")}>
        <div className="ct-lang">
          <Segments label={t("languageTabs")} value={lang} onChange={onLang} options={[{ value: "en", label: "English" }, { value: "km", label: "ខ្មែរ" }]} />
          <p className="adm-meta">{lang === "en" ? t("englishFirst") : t("khmerOptional")}</p>
        </div>
        <div className="af-fields">
          <Field label={t("titleField")} required={lang === "en"} error={titleError} labelSuffix={<Counter length={text.title.length} max={LIMITS.title} />}>
            {(p) => (
              <textarea
                {...p}
                className="ct-headline"
                lang={lang}
                rows={1}
                value={text.title}
                maxLength={LIMITS.title}
                placeholder={t("titlePlaceholder")}
                onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                onChange={(e) => setText({ title: e.target.value.replace(/\n/g, " ") })}
              />
            )}
          </Field>
          <Field label={t("summaryField")} error={errorOf(`content.${lang}.summary`)} labelSuffix={<Counter length={text.summary.length} max={LIMITS.summary} />}>
            {(p) => <textarea {...p} lang={lang} rows={2} value={text.summary} maxLength={LIMITS.summary} placeholder={t("summaryPlaceholder")} onChange={(e) => setText({ summary: e.target.value })} />}
          </Field>
          <Field label={t("bodyField")}>
            {(p) => <textarea {...p} lang={lang} rows={6} value={text.body} maxLength={LIMITS.body} onChange={(e) => setText({ body: e.target.value })} />}
          </Field>
          <div className={FIELD_GRID_CLASS}>
            <Field label={t("ctaLabelField")} error={errorOf("content.en.ctaLabel")}>
              {(p) => <input {...p} lang={lang} value={text.ctaLabel} maxLength={LIMITS.ctaLabel} onChange={(e) => setText({ ctaLabel: e.target.value })} />}
            </Field>
            <Field label={t("ctaUrl")} hint={t("ctaUrlHelp")} error={errorOf("ctaUrl")}>
              {(p) => <input {...p} value={value.ctaUrl ?? ""} placeholder="/books" onChange={(e) => onChange({ ctaUrl: e.target.value })} />}
            </Field>
          </div>
        </div>
      </section>

      <Picture url={value.imageUrl} onChange={(imageUrl) => onChange({ imageUrl })} onUploading={onUploading} />
    </>
  );
}

function Picture({ url, onChange, onUploading }: { url: string | null; onChange: (url: string | null) => void; onUploading: (busy: boolean) => void }) {
  const t = useTranslations("adminAnnouncements.composer.content");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    // Only a type the browser is sure about is refused here. An empty one,
    // common for photos picked on iOS, is left to the server, which reads the
    // file itself.
    if (file.type && !ACCEPTED_IMAGE_TYPES.includes(file.type)) return setError(t("imageBadType"));
    if (file.size > MAX_IMAGE_BYTES) return setError(t("imageTooLarge"));
    setBusy(true);
    onUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await uploadToZima(body, "announcements");
      if ("error" in res) setError(res.error);
      else onChange(res.publicUrl);
    } catch (err) {
      setError(t("imageUploadFailed", { error: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusy(false);
      onUploading(false);
    }
  }

  return (
    <section className="ct-rule" aria-labelledby="ann-picture">
      <h2 id="ann-picture" className="af-label">{t("image")}</h2>
      <input
        type="file"
        id="ann-image-input"
        accept="image/*"
        aria-label={t("image")}
        className="af-file sr-only"
        disabled={busy}
        onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {url ? (
        <div className="ct-picture">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" aria-busy={busy} />
          <div>
            <label htmlFor="ann-image-input" className="adm-link"><RefreshCw aria-hidden="true" /> {t("replaceImage")}</label>
            <button type="button" className="adm-link" disabled={busy} onClick={() => onChange(null)}><Trash2 aria-hidden="true" /> {t("removeImage")}</button>
          </div>
        </div>
      ) : (
        <label
          htmlFor="ann-image-input"
          className="af-drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy) pick(e.dataTransfer.files[0]);
          }}
        >
          <ImagePlus aria-hidden="true" />
          <b>{t("chooseImage")}</b>
          <span>{t("imageHint")}</span>
        </label>
      )}
      {busy && <p role="status" className="af-hint">{t("uploading")}</p>}
      {error && <p role="alert" className="af-error">{error}</p>}
    </section>
  );
}
