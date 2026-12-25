"use client";

import { useLocale, useTranslations } from "next-intl";
import { dayTime, fromTimeInput, toTimeInput } from "@/components/admin/content/dates";
import Segments from "@/components/admin/content/Segments";
import { FIELD_GRID_CLASS, Field } from "@/components/admin/kit/form";
import { truncatePreview } from "@/lib/admin/announcements/shared";
import type { AnnouncementInput } from "@/lib/admin/announcements/validation";
import { PLACES } from "../words";
import type { StepProps } from "./MessageFields";

/** Last step: when it goes out, how it behaves, and a look at the whole. */
export default function SendFields({ value, onChange, errorOf, canPush }: StepProps & { canPush: boolean }) {
  const t = useTranslations("adminAnnouncements.composer.schedule");
  const tReview = useTranslations("adminAnnouncements.composer.review");
  const { schedule } = value;
  const setSchedule = (next: Partial<typeof schedule>) => onChange({ schedule: { ...schedule, ...next } });
  const mode = schedule.mode === "schedule" ? "schedule" : "now";
  const warnings = warningsOf(value);

  return (
    <>
      <h2 className="af-h mb-4">{t("legend")}</h2>
      <div className="af-fields">
        <div className="max-w-md">
          <Segments label={t("legend")} value={mode} onChange={(next) => setSchedule({ mode: next })} options={[{ value: "now", label: t("mode.now") }, { value: "schedule", label: t("mode.schedule") }]} />
          <p className="af-hint">{t(`modeDescription.${mode}`)}</p>
        </div>
        <div className={FIELD_GRID_CLASS}>
          {mode === "schedule" && (
            <Field label={t("scheduledAt")} required hint={t("timezone")} error={errorOf("schedule.scheduledAt")}>
              {(p) => <input {...p} type="datetime-local" value={toTimeInput(schedule.scheduledAt)} onChange={(e) => setSchedule({ scheduledAt: fromTimeInput(e.target.value) })} />}
            </Field>
          )}
          <Field label={t("expiresAt")} hint={t("expiresAtHelp")} error={errorOf("schedule.expiresAt")}>
            {(p) => <input {...p} type="datetime-local" value={toTimeInput(schedule.expiresAt)} onChange={(e) => setSchedule({ expiresAt: fromTimeInput(e.target.value) })} />}
          </Field>
        </div>
      </div>

      <fieldset className="ct-rule" aria-label={t("displayLegend")}>
        {(["pinned", "dismissible"] as const).map((key) => (
          <label key={key} className="af-choice">
            <input type="checkbox" checked={value[key]} onChange={(e) => onChange({ [key]: e.target.checked })} />
            <span>
              <b>{t(key)}</b>
              <small>{t(`${key}Help`)}</small>
            </span>
          </label>
        ))}
      </fieldset>

      <section className="ct-rule" aria-labelledby="ann-summary">
        <h2 id="ann-summary" className="af-h mb-3">{tReview("summaryTitle")}</h2>
        <SendSummary value={value} />
        {(warnings.length > 0 || (value.channels.push && !canPush)) && (
          <div className="af-note af-note--wait mt-5">
            <b>{tReview("warningsHeading")}</b>
            <ul>
              {value.channels.push && !canPush && <li>{tReview("noPushPermissionWarning")}</li>}
              {warnings.map((key) => <li key={key}>{tReview(key)}</li>)}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}

/** Who gets it, where and when. Also what the confirmation shows. */
export function SendSummary({ value }: { value: AnnouncementInput }) {
  const t = useTranslations("adminAnnouncements.composer.review");
  const tPlace = useTranslations("adminAnnouncements.place");
  const tAudience = useTranslations("adminAnnouncements.filters.audience");
  const tRole = useTranslations("adminAnnouncements.role");
  const locale = useLocale();
  const { audience, schedule } = value;
  const later = schedule.mode === "schedule";
  return (
    <dl className="ct-facts">
      <dt>{t("summaryAudience")}</dt>
      <dd>{audience.type === "role" && audience.roles.length ? audience.roles.map((r) => (tRole.has(r) ? tRole(r) : r)).join(", ") : tAudience(audience.type)}</dd>
      <dt>{t("summaryChannels")}</dt>
      <dd>{PLACES.filter((place) => value.channels[place]).map((place) => tPlace(place)).join(", ") || "–"}</dd>
      <dt>{t("summaryMode")}</dt>
      <dd>{later ? dayTime(schedule.scheduledAt, locale) : t("summaryImmediate")}</dd>
      <dt>{t("summaryExpiresAt")}</dt>
      <dd>{schedule.expiresAt ? dayTime(schedule.expiresAt, locale) : t("noEnd")}</dd>
    </dl>
  );
}

/** What is allowed but probably not meant. */
function warningsOf(value: AnnouncementInput): string[] {
  return [
    !value.content.km.title.trim() && "warnMissingKm",
    truncatePreview(value.content.en.title, 60).truncated && "warnTitleTruncated",
    value.channels.banner && value.audience.type !== "all_active" && "warnBannerRestrictedAudience",
  ].filter((key): key is string => Boolean(key));
}
