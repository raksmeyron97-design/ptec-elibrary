"use client";

import { useTranslations } from "next-intl";
import { FIELD_FULL_CLASS, FIELD_GRID_CLASS, Field, FormSelect } from "@/components/admin/kit/form";
import { EVENT_FORMATS, EVENT_STATUS_OVERRIDES } from "@/lib/admin/posts-shared";

export type EventDraft = {
  startAt: string; // datetime-local
  endAt: string; // datetime-local
  location: string;
  format: string; // "" | EventFormatValue
  registrationUrl: string;
  registrationDeadline: string; // datetime-local
  statusOverride: string; // "" | EventStatusOverrideValue
};

/**
 * The fields of a post in the Event category. All optional: a start time makes
 * the public page call it coming, happening now or over; the last field says it
 * was cancelled or postponed.
 */
export default function PostEventDetails({
  value,
  onChange,
  errors,
  disabled,
}: {
  value: EventDraft;
  onChange: (next: Partial<EventDraft>) => void;
  errors?: { startAt?: string; endAt?: string; registrationUrl?: string };
  disabled?: boolean;
}) {
  const t = useTranslations("adminPostForm.event");

  return (
    <section className="ct-rule" aria-labelledby="post-event-heading">
      <h2 id="post-event-heading" className="af-h">{t("title")}</h2>
      <p className="af-sub mb-5">{t("help")}</p>
      <div className={FIELD_GRID_CLASS}>
        <Field label={t("startLabel")} error={errors?.startAt}>
          {(p) => <input {...p} type="datetime-local" value={value.startAt} disabled={disabled} onChange={(e) => onChange({ startAt: e.target.value })} />}
        </Field>
        <Field label={t("endLabel")} error={errors?.endAt}>
          {(p) => <input {...p} type="datetime-local" value={value.endAt} disabled={disabled} onChange={(e) => onChange({ endAt: e.target.value })} />}
        </Field>
        <Field label={t("locationLabel")}>
          {(p) => <input {...p} type="text" value={value.location} disabled={disabled} placeholder={t("locationPlaceholder")} onChange={(e) => onChange({ location: e.target.value })} />}
        </Field>
        <FormSelect
          name=""
          label={t("formatLabel")}
          value={value.format}
          onChange={(format) => onChange({ format })}
          disabled={disabled}
          options={[{ value: "", label: t("formatNone") }, ...EVENT_FORMATS.map((f) => ({ value: f, label: t(`format.${f}`) }))]}
        />
        <Field label={t("registrationUrlLabel")} error={errors?.registrationUrl} className={FIELD_FULL_CLASS}>
          {(p) => (
            <input {...p} type="url" inputMode="url" value={value.registrationUrl} disabled={disabled} placeholder="https://" onChange={(e) => onChange({ registrationUrl: e.target.value })} />
          )}
        </Field>
        <Field label={t("registrationDeadlineLabel")}>
          {(p) => (
            <input {...p} type="datetime-local" value={value.registrationDeadline} disabled={disabled} onChange={(e) => onChange({ registrationDeadline: e.target.value })} />
          )}
        </Field>
        <FormSelect
          name=""
          label={t("statusOverrideLabel")}
          value={value.statusOverride}
          onChange={(statusOverride) => onChange({ statusOverride })}
          disabled={disabled}
          options={[{ value: "", label: t("statusOverrideNone") }, ...EVENT_STATUS_OVERRIDES.map((s) => ({ value: s, label: t(`statusOverride.${s}`) }))]}
        />
      </div>
      <p className="af-hint">{t("timezoneNote")}</p>
    </section>
  );
}
