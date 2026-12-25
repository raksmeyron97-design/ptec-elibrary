"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { createAnnouncementTemplate, updateAnnouncementTemplate, type TemplateInput } from "@/app/(admin)/admin/(protected)/announcements/templates-actions";
import Popup from "@/components/admin/content/Popup";
import Segments from "@/components/admin/content/Segments";
import { useLastTarget } from "@/components/admin/ebooks/useReturnFocus";
import { useToast } from "@/components/admin/kit";
import { BTN_PRIMARY, BTN_QUIET, ButtonBusy, FIELD_FULL_CLASS, FIELD_GRID_CLASS, Field, FormSelect } from "@/components/admin/kit/form";
import { ANNOUNCEMENT_TYPES, LIMITS, PRIORITIES, normalizePriority } from "@/lib/admin/announcements/shared";
import type { AnnouncementTemplateRow } from "@/lib/admin/announcements/templates";
import { checkDestinationUrl } from "@/lib/admin/announcements/url-safety";
import { PLACES } from "./words";

const FORM_ID = "announcement-template";

function inputOf(tpl: AnnouncementTemplateRow | null): TemplateInput {
  return {
    name: tpl?.name ?? "",
    type: tpl?.type ?? "general",
    priority: tpl?.priority ?? "normal",
    titleEn: tpl?.titleEn ?? "",
    titleKm: tpl?.titleKm ?? "",
    summaryEn: tpl?.summaryEn ?? "",
    summaryKm: tpl?.summaryKm ?? "",
    bodyEn: tpl?.bodyEn ?? "",
    bodyKm: tpl?.bodyKm ?? "",
    ctaLabelEn: tpl?.ctaLabelEn ?? "",
    ctaLabelKm: tpl?.ctaLabelKm ?? "",
    ctaUrl: tpl?.ctaUrl ?? "",
    defaultChannels: tpl
      ? { inApp: tpl.defaultChannels.in_app, banner: tpl.defaultChannels.banner, push: tpl.defaultChannels.push }
      : { inApp: true, banner: false, push: false },
  };
}

export default function TemplateEditor({ editing, onClose, onSaved }: { editing: { template: AnnouncementTemplateRow | null } | null; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("adminAnnouncements.templates");
  const [saving, setSaving] = useState(false);
  const [opened, setOpened] = useState(0);
  const [wasOpen, setWasOpen] = useState(false);
  const shown = useLastTarget(editing);
  // Every opening starts from the saved text, not from the last one typed.
  if (wasOpen !== (editing !== null)) {
    setWasOpen(editing !== null);
    if (editing) setOpened(opened + 1);
  }
  return (
    <Popup
      open={editing !== null}
      onClose={onClose}
      busy={saving}
      title={shown?.template ? t("editTemplate") : t("newTemplate")}
      foot={
        <>
          <button type="button" className={BTN_QUIET} disabled={saving} onClick={onClose}>{t("cancel")}</button>
          <button type="submit" form={FORM_ID} className={BTN_PRIMARY} disabled={saving}>{saving ? <ButtonBusy label={t("save")} /> : t("save")}</button>
        </>
      }
    >
      {shown && <TemplateFields key={opened} template={shown.template} onSaving={setSaving} onSaved={onSaved} />}
    </Popup>
  );
}

function TemplateFields({ template, onSaving, onSaved }: { template: AnnouncementTemplateRow | null; onSaving: (busy: boolean) => void; onSaved: () => void }) {
  const t = useTranslations("adminAnnouncements.templates");
  const tText = useTranslations("adminAnnouncements.composer.content");
  const tError = useTranslations("adminAnnouncements.composer.errors");
  const tType = useTranslations("adminAnnouncements.type");
  const tPlace = useTranslations("adminAnnouncements.place");
  const tPriority = useTranslations("adminAnnouncements.filters.priority");
  const toast = useToast();
  const [form, setForm] = useState(() => inputOf(template));
  const [lang, setLang] = useState<"En" | "Km">("En");
  const [tried, setTried] = useState(false);
  const patch = (next: Partial<TemplateInput>) => setForm((prev) => ({ ...prev, ...next }));
  const html = lang === "Km" ? "km" : "en";
  // The server drops an address it does not trust without a word, so say it here.
  const badUrl = form.ctaUrl.trim() !== "" && !checkDestinationUrl(form.ctaUrl).ok;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!form.titleEn.trim()) setLang("En");
    if (!form.name.trim() || !form.titleEn.trim() || badUrl) return;
    onSaving(true);
    try {
      if (template) await updateAnnouncementTemplate(template.id, form);
      else await createAnnouncementTemplate(form);
      toast.success(t("toasts.saved"));
      onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("toasts.failed"));
    } finally {
      onSaving(false);
    }
  }

  return (
    <form id={FORM_ID} onSubmit={save} noValidate>
      <div className={FIELD_GRID_CLASS}>
        <Field label={t("nameField")} required className={FIELD_FULL_CLASS} error={tried && !form.name.trim() ? t("needName") : undefined}>
          {(p) => <input {...p} value={form.name} data-autofocus onChange={(e) => patch({ name: e.target.value })} />}
        </Field>
        <FormSelect name="" label={t("typeField")} value={form.type} onChange={(type) => patch({ type })} options={ANNOUNCEMENT_TYPES.map((type) => ({ value: type, label: tType(type) }))} />
        <div>
          <p className="af-label">{t("priorityField")}</p>
          <Segments label={t("priorityField")} value={normalizePriority(form.priority)} onChange={(priority) => patch({ priority })} options={PRIORITIES.map((p) => ({ value: p, label: tPriority(p) }))} />
        </div>
      </div>

      <div className="ct-rule">
        <div className="ct-lang">
          <Segments label={tText("languageTabs")} value={lang} onChange={setLang} options={[{ value: "En", label: "English" }, { value: "Km", label: "ខ្មែរ" }]} />
        </div>
        <div className="af-fields">
          <Field label={tText("titleField")} required={lang === "En"} error={tried && lang === "En" && !form.titleEn.trim() ? tError("content_en_title") : undefined}>
            {(p) => <input {...p} lang={html} maxLength={LIMITS.title} value={form[`title${lang}`]} onChange={(e) => patch({ [`title${lang}`]: e.target.value })} />}
          </Field>
          <Field label={tText("summaryField")}>
            {(p) => <textarea {...p} lang={html} rows={2} maxLength={LIMITS.summary} value={form[`summary${lang}`]} onChange={(e) => patch({ [`summary${lang}`]: e.target.value })} />}
          </Field>
          <Field label={tText("bodyField")}>
            {(p) => <textarea {...p} lang={html} rows={4} maxLength={LIMITS.body} value={form[`body${lang}`]} onChange={(e) => patch({ [`body${lang}`]: e.target.value })} />}
          </Field>
          <div className={FIELD_GRID_CLASS}>
            <Field label={tText("ctaLabelField")}>
              {(p) => <input {...p} lang={html} maxLength={LIMITS.ctaLabel} value={form[`ctaLabel${lang}`]} onChange={(e) => patch({ [`ctaLabel${lang}`]: e.target.value })} />}
            </Field>
            <Field label={tText("ctaUrl")} error={tried && badUrl ? tError("ctaUrl") : undefined}>
              {(p) => <input {...p} value={form.ctaUrl} placeholder="/books" onChange={(e) => patch({ ctaUrl: e.target.value })} />}
            </Field>
          </div>
        </div>
      </div>

      <fieldset className="ct-rule">
        <legend className="af-label float-left w-full">{t("defaultChannelsField")}</legend>
        <div className="ct-roles clear-both">
          {PLACES.map((place) => (
            <label key={place} className="af-choice">
              <input type="checkbox" checked={form.defaultChannels[place]} onChange={(e) => patch({ defaultChannels: { ...form.defaultChannels, [place]: e.target.checked } })} />
              <span>{tPlace(place)}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </form>
  );
}
