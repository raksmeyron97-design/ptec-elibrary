"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { sendTestAnnouncementPush } from "@/app/(admin)/admin/(protected)/announcements/actions";
import { useToast } from "@/components/admin/kit";
import { FIELD_GRID_CLASS, Field } from "@/components/admin/kit/form";
import { AUDIENCE_TYPES, LIMITS, TARGETABLE_ROLES } from "@/lib/admin/announcements/shared";
import { PLACES } from "../words";
import type { StepProps } from "./MessageFields";
import PeoplePicker from "./PeoplePicker";

/** Second step: where the announcement shows, and to whom. */
export default function ReadersFields({ value, onChange, errorOf, canPush }: StepProps & { canPush: boolean }) {
  const t = useTranslations("adminAnnouncements.composer.channels");
  const tAudience = useTranslations("adminAnnouncements.composer.audience");
  const tPlace = useTranslations("adminAnnouncements.place");
  const tRole = useTranslations("adminAnnouncements.role");
  const { audience, channels } = value;
  const setAudience = (next: Partial<typeof audience>) => onChange({ audience: { ...audience, ...next } });

  return (
    <>
      <fieldset aria-describedby="ann-channels-error">
        <legend className="af-h mb-2">{t("legend")}</legend>
        {PLACES.map((place) => (
          <label key={place} className="af-choice">
            <input
              type="checkbox"
              checked={channels[place]}
              disabled={place === "push" && !canPush}
              onChange={(e) => onChange({ channels: { ...channels, [place]: e.target.checked } })}
            />
            <span>
              <b>{tPlace(place)}</b>
              <small>{place === "push" && !canPush ? t("pushNoPermission") : t(`${place}Description`)}</small>
            </span>
          </label>
        ))}
        {errorOf("channels") && <p id="ann-channels-error" role="alert" className="af-error">{errorOf("channels")}</p>}
      </fieldset>
      {channels.push && <PushFields value={value} onChange={onChange} errorOf={errorOf} canPush={canPush} />}

      <fieldset className="ct-rule">
        <legend className="af-h float-left mb-2 w-full">{tAudience("legend")}</legend>
        <div className="clear-both">
          {AUDIENCE_TYPES.map((type) => (
            <label key={type} className="af-choice">
              <input type="radio" name="audience-type" checked={audience.type === type} onChange={() => setAudience({ type })} />
              <span>
                <b>{tAudience(`type.${type}`)}</b>
                <small>{tAudience(`typeDescription.${type}`)}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {audience.type === "role" && (
        <fieldset className="ct-inner">
          <legend className="af-label">{tAudience("selectRoles")}</legend>
          <div className="ct-roles">
            {TARGETABLE_ROLES.map((role) => (
              <label key={role} className="af-choice">
                <input
                  type="checkbox"
                  checked={audience.roles.includes(role)}
                  onChange={(e) => setAudience({ roles: e.target.checked ? [...audience.roles, role] : audience.roles.filter((r) => r !== role) })}
                />
                <span>{tRole(role)}</span>
              </label>
            ))}
          </div>
          {errorOf("audience.roles") && <p role="alert" className="af-error">{errorOf("audience.roles")}</p>}
        </fieldset>
      )}
      {audience.type === "individual" && <PeoplePicker ids={audience.userIds} onChange={(userIds) => setAudience({ userIds })} error={errorOf("audience.userIds")} />}
    </>
  );
}

function PushFields({ value, onChange, errorOf, canPush }: StepProps & { canPush: boolean }) {
  const t = useTranslations("adminAnnouncements.composer.channels");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const { push } = value;
  const setPush = (next: Partial<typeof push>) => onChange({ push: { ...push, ...next } });

  async function sendTest() {
    setBusy(true);
    try {
      const title = push.title.trim() || value.content.en.title.trim();
      const body = push.body.trim() || value.content.en.summary.trim() || value.content.en.title.trim();
      const url = push.url.trim() || value.ctaUrl?.trim() || "/";
      const res = await sendTestAnnouncementPush({ title, body, url });
      toast.success(t("testSent", { count: res.sent }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("testFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ct-inner">
      <h3 className="adm-title mb-3">{t("pushText")}</h3>
      <div className="af-fields">
        <Field label={t("pushTitleField")} hint={t("pushTitlePlaceholder")} error={errorOf("push.title")}>
          {(p) => <input {...p} value={push.title} maxLength={LIMITS.pushTitle} placeholder={value.content.en.title} onChange={(e) => setPush({ title: e.target.value })} />}
        </Field>
        <Field label={t("pushBodyField")} hint={t("pushBodyPlaceholder")} error={errorOf("push.body")}>
          {(p) => <textarea {...p} rows={2} value={push.body} maxLength={LIMITS.pushBody} placeholder={value.content.en.summary} onChange={(e) => setPush({ body: e.target.value })} />}
        </Field>
        <div className={FIELD_GRID_CLASS}>
          <Field label={t("pushUrlField")} hint={t("pushUrlHelp")} error={errorOf("push.url")}>
            {(p) => <input {...p} value={push.url} placeholder={value.ctaUrl || "/"} onChange={(e) => setPush({ url: e.target.value })} />}
          </Field>
          <Field label={t("pushTtlField")} hint={t("pushTtlHelp")} error={errorOf("push.ttlSeconds")}>
            {(p) => <input {...p} type="number" min={0} value={push.ttlSeconds ?? ""} placeholder="86400" onChange={(e) => setPush({ ttlSeconds: e.target.value ? Number(e.target.value) : null })} />}
          </Field>
        </div>
      </div>
      {canPush && (
        <>
          <button type="button" className="adm-btn mt-4" disabled={busy} onClick={sendTest}>
            <Send aria-hidden="true" /> {t("sendTest")}
          </button>
          <p className="af-hint">{t("testHint")}</p>
        </>
      )}
    </div>
  );
}
