import { getLocale, getTranslations } from "next-intl/server";
import {
  deriveEventStatus,
  isRegistrationOpen,
  formatEventDateRange,
  formatEventTime,
  type EventFields,
} from "@/lib/posts/event-status";
import { CalendarPlus } from "lucide-react";
import { langFor } from "@/lib/i18n/script";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui/record/styles";

/** Google Calendar "add event" template URL (UTC, all-day-safe). */
function googleCalendarUrl(title: string, startIso: string, endIso: string | null): string {
  const fmt = (iso: string) =>
    new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = fmt(startIso);
  const end = endIso
    ? fmt(endIso)
    : fmt(new Date(new Date(startIso).getTime() + 60 * 60 * 1000).toISOString());
  const p = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${start}/${end}` });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

/**
 * The event facts beside a post's detail page. Server component: it derives
 * the status from request time and shows a registration action only when it is
 * genuinely open (never for ended / cancelled / postponed events, or past the
 * deadline). External links carry safe rel attributes.
 */
export default async function PostEventPanel({
  event,
  title,
}: {
  event: EventFields;
  title: string;
}) {
  const t = await getTranslations("posts");
  const locale = await getLocale();
  const now = new Date();
  const status = deriveEventStatus(event, now);
  if (!status) return null;

  const regOpen = isRegistrationOpen(event, now);
  const formatLabel = event.format ? t(`eventFormat.${event.format}` as never) : null;

  const rows: { label: string; value: string }[] = [];
  if (event.startAt) {
    rows.push({
      label: t("eventDateLabel"),
      value: formatEventDateRange(event.startAt, event.endAt, locale),
    });
    rows.push({
      label: t("eventTimeLabel"),
      value: event.endAt
        ? `${formatEventTime(event.startAt, locale)} – ${formatEventTime(event.endAt, locale)}`
        : formatEventTime(event.startAt, locale),
    });
  }
  if (event.location) rows.push({ label: t("eventLocationLabel"), value: event.location });
  if (formatLabel) rows.push({ label: t("eventFormatLabel"), value: formatLabel });

  const note =
    status === "ended"
      ? t("eventEndedNote")
      : status === "cancelled"
        ? t("eventCancelledNote")
        : status === "postponed"
          ? t("eventPostponedNote")
          : null;

  return (
    <section aria-labelledby="post-event-heading" className="relative pt-[17px]">
      <span data-line aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] origin-left bg-accent" />
      <h2 id="post-event-heading" className="text-[15px] font-semibold text-text-heading">
        {t("aboutEvent")}
      </h2>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 pt-3 lg:grid-cols-1">
        {rows.map((row) => (
          <div key={row.label} className="min-w-0">
            <dt className="text-[13.5px] text-text-muted">{row.label}</dt>
            <dd lang={langFor(row.value, locale) ?? undefined} className="text-[15px] font-medium text-text-heading [overflow-wrap:anywhere]">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>

      {status === "ongoing" && (
        <p className="mt-3.5 text-[14.5px] font-semibold text-brand">{t("eventStatus.ongoing")}</p>
      )}
      {note && (
        <p
          className={`mt-3.5 text-[14.5px] ${
            status === "cancelled" ? "font-semibold text-danger" : status === "postponed" ? "font-semibold text-warning" : "text-text-muted"
          }`}
        >
          {note}
        </p>
      )}

      {/* No registration button for an event that is over, or past its deadline. */}
      {regOpen && event.registrationUrl && (
        <a
          href={event.registrationUrl}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={`${BUTTON_PRIMARY} mt-4 w-full no-underline`}
        >
          {t("eventRegisterCta")}
          <span className="sr-only">. {t("eventExternalNote")}</span>
        </a>
      )}
      {regOpen && event.registrationDeadline && (
        <p className="mt-2 text-[14px] text-text-muted">
          {t("eventRegistrationDeadline", { date: formatEventDateRange(event.registrationDeadline, null, locale) })}
        </p>
      )}
      {!regOpen && event.registrationUrl && status === "upcoming" && (
        <p className="mt-3.5 text-[14.5px] text-text-muted">{t("eventRegistrationClosed")}</p>
      )}

      {event.startAt && (status === "upcoming" || status === "ongoing") && (
        <a
          href={googleCalendarUrl(title, event.startAt, event.endAt)}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={`${BUTTON_SECONDARY} mt-3 w-full no-underline`}
        >
          <CalendarPlus aria-hidden="true" />
          {t("eventAddToCalendar")}
        </a>
      )}
    </section>
  );
}
