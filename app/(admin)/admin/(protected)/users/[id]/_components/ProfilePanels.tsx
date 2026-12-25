"use client";

/**
 * The four panels of one reader's page: Overview, Access profile, Library
 * activity, Admin trail. Nothing here fetches: the page loaded it all in one
 * pass (lib/admin/user-profile.ts), so switching tabs costs no round trip.
 */

import { useLocale, useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";
import { AgoText, DateText, Part, count, plainDate } from "@/components/admin/users/parts";
import { computeDownloadProfileStatus } from "@/lib/profile/download-profile-shared";
import {
  ACCESS_PROFILE_FIELDS,
  ACTIVITY_METRIC_KEYS,
  hasValue,
  type AccessProfileField,
  type UserProfile,
} from "@/lib/admin/user-profile-shared";
import { DataRow, Meter, SectionState } from "./profile-ui";

// ── Overview ─────────────────────────────────────────────────────────────────

export function OverviewPanel({ profile }: { profile: UserProfile }) {
  const t = useTranslations("adminUsers.profile");
  const { counts, countsState, inProgress, recentActivity, activityState } = profile;

  return (
    <>
      <Part title={t("atAGlance")} description={t("atAGlanceHint")}>
        <SectionState state={countsState} emptyMessage={t("noActivity")}>
          <ul className="ppl-counts">
            {ACTIVITY_METRIC_KEYS.map((key) => (
              <li key={key}>
                <b>{count(counts[key])}</b>
                <span>{t(`metrics.${key}`)}</span>
              </li>
            ))}
          </ul>
        </SectionState>
      </Part>

      <Part title={t("continueReading")} description={t("continueReadingHint")}>
        {inProgress.length === 0 ? (
          <div className="ppl-quiet">{t("noReadingProgress")}</div>
        ) : (
          <ul className="ppl-rows">
            {inProgress.map((item) => (
              <li key={item.bookId}>
                <div className="ppl-between">
                  {item.slug ? (
                    <a href={`/books/${item.slug}`} target="_blank" rel="noreferrer" className="ppl-name">
                      {item.title}
                    </a>
                  ) : (
                    <span className="ppl-name">{item.title}</span>
                  )}
                  <span className="ppl-code">{item.percent}%</span>
                </div>
                <div className="py-2">
                  <Meter
                    percent={item.percent}
                    label={t("progressOf", { title: item.title, percent: item.percent })}
                    tone={item.percent >= 95 ? "success" : "brand"}
                  />
                </div>
                <div className="adm-meta">{t("lastReadLabel")} <AgoText iso={item.updatedAt} /></div>
              </li>
            ))}
          </ul>
        )}
      </Part>

      <Part title={t("recentActivity")}>
        <SectionState state={activityState} emptyMessage={t("noActivity")}>
          <ul className="ppl-rows">
            {recentActivity.map((item, i) => (
              <li key={`${item.kind}-${item.at}-${i}`} className="ppl-between">
                <div>
                  {/* The verb and the subject are separate values: the sentence
                      is written in the viewer's language, not on the server. */}
                  {item.kind === "download"
                    ? t("activity.downloaded", { title: item.subject ?? t("deletedResource") })
                    : t("activity.reviewed", {
                        title: item.subject ?? t("deletedResource"),
                        rating: item.rating ?? 0,
                      })}
                  <div className="adm-meta"><AgoText iso={item.at} /></div>
                </div>
                {item.href && (
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={t("openResource", { title: item.subject ?? "" })}
                    className="adm-act"
                  >
                    <ExternalLink aria-hidden="true" />
                  </a>
                )}
              </li>
            ))}
          </ul>
        </SectionState>
      </Part>
    </>
  );
}

// ── Access profile ───────────────────────────────────────────────────────────

/**
 * The record the reader filled in to unlock thesis downloads. It is the reason
 * this page exists: a librarian approving restricted access could see the
 * request and not the credentials behind it.
 */
export function AccessPanel({ profile }: { profile: UserProfile }) {
  const t = useTranslations("adminUsers.profile");
  // The reader's OWN label catalogue — the same strings their Settings form
  // shows them. One column, one word, on both screens.
  const tDl = useTranslations("downloadProfile");
  const locale = useLocale();
  const { accessProfile, accessProfileState } = profile;

  /* The verdict that actually gates a thesis download, from the one pure
     function the download route and the permission engine use. A local
     calculator here could report "ready" over a refusal. */
  const status = computeDownloadProfileStatus(accessProfile);
  const consented =
    !status.missingFields.includes("responsible_use_accepted_at") &&
    !status.missingFields.includes("download_privacy_consent_at");

  const value = (field: AccessProfileField): string | null => {
    if (!accessProfile) return null;
    const raw = accessProfile[field.key];
    if (!hasValue(raw)) return null;
    // A stored enum is a KEY: translated when the catalogue knows it, printed
    // as itself when a later migration adds a value this build has no word for.
    const key = field.enumNs ? `${field.enumNs}.${raw}` : null;
    const label = key && tDl.has(key) ? tDl(key) : raw;
    // "Other" is a bucket, not an answer — the reader's own words ride with it.
    if (field.key === "download_purpose" && raw === "other" && hasValue(accessProfile.download_purpose_other)) {
      return `${label} — ${accessProfile.download_purpose_other}`;
    }
    return label;
  };

  const institutional = ACCESS_PROFILE_FIELDS.filter((f) => !f.sensitive);
  const personal = ACCESS_PROFILE_FIELDS.filter((f) => f.sensitive);

  const missing = status.missingFields
    .map((f) =>
      tDl.has(`fields.${f}`)
        ? tDl(`fields.${f}`)
        : f === "responsible_use_accepted_at"
          ? tDl("consent.responsibleShort")
          : f === "download_privacy_consent_at"
            ? tDl("consent.privacyShort")
            : f,
    )
    .join(", ");

  return (
    <>
      <Part
        title={t("accessProfile")}
        description={t("accessProfileHint")}
        actions={
          accessProfileState === "ready" ? (
            <span className={`adm-word ${status.complete ? "adm-word--ok" : "adm-word--wait"}`}>
              {status.complete ? t("downloadReady") : t("downloadBlocked")}
            </span>
          ) : null
        }
      >
        <SectionState state={accessProfileState} emptyMessage={t("noAccessProfile")}>
          <div className="ppl-between pb-2">
            <span>{t("completeness")}</span>
            <span className="ppl-code">{status.percent}%</span>
          </div>
          <Meter
            percent={status.percent}
            label={t("completeness")}
            tone={status.complete ? "success" : status.percent >= 50 ? "brand" : "warning"}
          />
          {/* Which fields are missing, by name: "why can this reader not
              download?" needs the answer, not a percentage. */}
          <div className="adm-meta py-3">
            {missing && <div>{t("missingPrefix")} {missing}</div>}
            {status.updatedAt && <div>{t("profileUpdated", { date: plainDate(status.updatedAt, locale) })}</div>}
          </div>
          <dl className="ppl-facts">
            {institutional.map((field) => (
              <DataRow key={field.key} label={tDl(`fields.${field.key}`)} value={value(field)} />
            ))}
          </dl>
        </SectionState>
      </Part>

      {accessProfileState === "ready" && (
        <Part title={t("personalDetails")} description={t("personalDetailsHint")}>
          <dl className="ppl-facts">
            {personal.map((field) => (
              <DataRow
                key={field.key}
                label={tDl(`fields.${field.key}`)}
                value={value(field)}
                mono={field.key === "student_staff_id"}
              />
            ))}
          </dl>
        </Part>
      )}

      <Part title={t("consents")} description={t("consentsHint")}>
        <SectionState state={accessProfileState} emptyMessage={t("noAccessProfile")}>
          <ul className="ppl-rows">
            <ConsentRow label={tDl("consent.responsibleShort")} at={accessProfile?.responsible_use_accepted_at ?? null} />
            <ConsentRow label={tDl("consent.privacyShort")} at={accessProfile?.download_privacy_consent_at ?? null} />
          </ul>
          {!consented && <div className="af-note af-note--wait mt-3">{t("consentBlocksDownloads")}</div>}
        </SectionState>
      </Part>
    </>
  );
}

function ConsentRow({ label, at }: { label: string; at: string | null }) {
  const t = useTranslations("adminUsers.profile");
  const locale = useLocale();
  return (
    <li className="ppl-between">
      <span>{label}</span>
      <span className={at ? "adm-word adm-word--ok" : "adm-word adm-word--wait"}>
        {at ? t("acceptedOn", { date: plainDate(at, locale) }) : t("notAccepted")}
      </span>
    </li>
  );
}

// ── Library activity ─────────────────────────────────────────────────────────

const REQUEST_CLASS: Record<string, string> = {
  pending: "adm-word--wait",
  approved: "adm-word--go",
  added: "adm-word--ok",
  rejected: "adm-word--plain",
};

export function ActivityPanel({ profile }: { profile: UserProfile }) {
  const t = useTranslations("adminUsers.profile");
  const { counts, countsState, requests, pushDevices } = profile;

  return (
    <>
      <Part title={t("libraryActivity")} description={t("libraryActivityHint")}>
        <SectionState state={countsState} emptyMessage={t("noActivity")}>
          <dl className="ppl-facts">
            {ACTIVITY_METRIC_KEYS.map((key) => (
              <DataRow key={key} label={t(`metrics.${key}`)} value={<span className="ppl-code">{count(counts[key])}</span>} />
            ))}
          </dl>
          <div className="ppl-sub pt-2">{t("privateContentNotice")}</div>
        </SectionState>
      </Part>

      <Part title={t("bookRequests")} description={t("bookRequestsHint")}>
        {requests.length === 0 ? (
          <div className="ppl-quiet">{t("noRequests")}</div>
        ) : (
          <ul className="ppl-rows">
            {requests.map((r) => (
              <li key={r.id} className="ppl-between">
                <div>
                  <div className="adm-title">{r.title}</div>
                  <div className="adm-meta"><AgoText iso={r.createdAt} /></div>
                </div>
                <span className={`adm-word ${REQUEST_CLASS[r.status] ?? "adm-word--plain"}`}>
                  {t.has(`requestStatus.${r.status}`) ? t(`requestStatus.${r.status}`) : r.status}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Part>

      <Part title={t("devices")} description={t("devicesHint")}>
        {pushDevices === null ? t("sectionUnavailable") : t("pushDevices", { count: pushDevices })}
      </Part>
    </>
  );
}

// ── Admin trail ──────────────────────────────────────────────────────────────

export function TrailPanel({ profile }: { profile: UserProfile }) {
  const t = useTranslations("adminUsers.profile");
  const { adminTrail, adminTrailState } = profile;

  return (
    <Part title={t("adminTrail")} description={t("adminTrailHint")}>
      <SectionState state={adminTrailState} emptyMessage={t("noAdminTrail")}>
        <ol className="ppl-rows">
          {adminTrail.map((item) => (
            <li key={item.id}>
              <div className="adm-title">
                {t.has(`trailAction.${item.action}`) ? t(`trailAction.${item.action}`) : item.action}
              </div>
              <div className="adm-meta">
                {item.actorName ? `${item.actorName}, ` : ""}
                <DateText iso={item.at} />
              </div>
            </li>
          ))}
        </ol>
      </SectionState>
    </Part>
  );
}
