"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { dayTime } from "@/components/admin/content/dates";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import type { AnnouncementDetail } from "@/lib/admin/announcements/query";
import { normalizePriority, normalizeStatus, normalizeType, normalizeAudienceType, type AnnouncementStatus } from "@/lib/admin/announcements/shared";
import ReaderPreview from "./ReaderPreview";
import { PLACES, PRIORITY_WORD, STATUS_WORD } from "./words";

const REASONS: Record<string, string> = { approved: "approved", rejected: "rejected", paused: "paused", "schedule cancelled": "unscheduled" };

/** Everything about one announcement: what readers get, how it is set up, how
 *  the push went and what happened to it. In the popup and on its own page. */
export default function AnnouncementReport({ detail }: { detail: AnnouncementDetail }) {
  const t = useTranslations("adminAnnouncements.detail");
  const tStatus = useTranslations("adminAnnouncements.status");
  const tType = useTranslations("adminAnnouncements.type");
  const tPlace = useTranslations("adminAnnouncements.place");
  const tPriority = useTranslations("adminAnnouncements.filters.priority");
  const tAudience = useTranslations("adminAnnouncements.filters.audience");
  const tRole = useTranslations("adminAnnouncements.role");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const { row } = detail;
  const [lang, setLang] = useState<"en" | "km">(locale === "km" && row.title_km ? "km" : "en");

  const status = normalizeStatus(row.status);
  const priority = normalizePriority(row.priority);
  const audience = normalizeAudienceType(row.audience_type);
  const on = { inApp: row.channel_in_app, banner: row.channel_banner, push: row.channel_push };
  const job = detail.jobs[0] ?? null;
  const body = lang === "km" ? row.body_km : row.body_en;
  const roleName = (role: string) => (tRole.has(role) ? tRole(role) : role);
  const reason = (text: string) => (REASONS[text] ? t(`reason.${REASONS[text]}`) : text.startsWith("duplicated from") ? t("reason.duplicated") : text);

  return (
    <div className="ct-report">
      <div>
        <ReaderPreview
          en={{ title: row.title_en, summary: row.summary_en ?? "", button: row.cta_label_en ?? "" }}
          km={{ title: row.title_km ?? "", summary: row.summary_km ?? "", button: row.cta_label_km ?? "" }}
          push={{ title: row.push_title ?? "", body: row.push_body ?? "" }}
          image={row.image_url}
          on={on}
          lang={lang}
          onLang={setLang}
        />
        {body && (
          <div className="ct-rule">
            <h3 className="adm-title">{t("contentHeading")}</h3>
            <p className="mt-1 whitespace-pre-wrap" dir="auto">{body}</p>
          </div>
        )}
      </div>

      <div>
        <p className="mb-3">
          <span className={STATUS_WORD[status]}>{tStatus(status)}</span>
          {priority !== "normal" && <span className={`ms-4 ${PRIORITY_WORD[priority]}`}>{tPriority(priority)}</span>}
        </p>
        <dl className="ct-facts">
          <Fact label={t("internalName")} value={row.internal_name} />
          <Fact label={t("kind")} value={tType(normalizeType(row.type))} />
          <Fact label={t("channels")} value={PLACES.filter((place) => on[place]).map((place) => tPlace(place)).join(", ") || "–"} />
          <Fact label={t("audience")} value={audience === "role" && row.audience_roles?.length ? row.audience_roles.map(roleName).join(", ") : tAudience(audience)} />
          {row.cta_url && <Fact label={t("ctaLabel")} value={[row.cta_label_en || row.cta_label_km, row.cta_url].filter(Boolean).join(" · ")} />}
          <Fact label={t("pinned")} value={row.pinned ? t("yes") : t("no")} />
          <Fact label={t("dismissible")} value={row.dismissible ? t("yes") : t("no")} />
          {row.scheduled_at && <Fact label={t("scheduledAt")} value={dayTime(row.scheduled_at, locale)} />}
          {row.published_at && <Fact label={t("publishedAt")} value={dayTime(row.published_at, locale)} />}
          {row.expires_at && <Fact label={t("expiresAt")} value={dayTime(row.expires_at, locale)} />}
          {detail.createdByName && <Fact label={t("creator")} value={detail.createdByName} />}
          {detail.approvedByName && <Fact label={t("approvedBy")} value={detail.approvedByName} />}
        </dl>

        {row.channel_push && (
          <section className="ct-rule">
            <h3 className="adm-title">{t("deliveryHeading")}</h3>
            {job ? (
              <>
                <dl className="ct-triple mt-2">
                  <div><dt>{t("sent")}</dt><dd>{t("sentOf", { sent: nf.format(job.sent), total: nf.format(job.total_targets) })}</dd></div>
                  <div><dt>{t("failed")}</dt><dd className={job.failed > 0 ? "ct-red" : undefined}>{nf.format(job.failed)}</dd></div>
                  <div><dt>{t("expired")}</dt><dd>{nf.format(job.expired)}</dd></div>
                </dl>
                <PushBar sent={job.sent} failed={job.failed} total={job.total_targets} />
                <p className="af-hint">{t("deliveryHonestyNote")}</p>
              </>
            ) : (
              <p className="adm-meta">{t("noDeliveryJobs")}</p>
            )}
          </section>
        )}

        <section className="ct-rule">
          <h3 className="adm-title">{t("timelineHeading")}</h3>
          {detail.history.length === 0 ? (
            <p className="adm-meta">{t("noHistory")}</p>
          ) : (
            <ol className="ct-history">
              {detail.history.map((h) => (
                <li key={h.id}>
                  <b>{tStatus(normalizeStatus(h.to_status) satisfies AnnouncementStatus)}</b>
                  {h.reason && <span dir="auto"> · {reason(h.reason)}</span>}
                  <p className="adm-meta">{[dayTime(h.created_at, locale), h.actorName].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt>{label}</dt>
      <dd dir="auto">{value}</dd>
    </>
  );
}

/** How much of a push arrived: blue for sent, red for failed. */
export function PushBar({ sent, failed, total }: { sent: number; failed: number; total: number }) {
  const share = (n: number) => `${total > 0 ? (n / total) * 100 : 0}%`;
  return (
    <span className="ct-push-bar" aria-hidden="true">
      <span style={{ width: share(sent) }} />
      <span style={{ width: share(failed) }} />
    </span>
  );
}
