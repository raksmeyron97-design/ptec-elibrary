import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import type { PostListItem } from "@/lib/posts-data";
import { formatDateParts, formatEventTime, isRegistrationOpen } from "@/lib/posts/event-status";
import { langFor } from "@/lib/i18n/script";
import { BUTTON_PRIMARY } from "@/components/ui/record/styles";

/**
 * The next thing a reader can come to, led by its date. The button registers
 * when registration is open; when it is not, the title is the way in.
 */
export default function NextEvent({ post, locale, now }: { post: PostListItem; locale: string; now: Date }) {
  const t = useTranslations("posts");
  const event = post.event;
  const parts = formatDateParts(event?.startAt ?? null, locale);
  if (!event || !parts) return null;
  const place = event.location || (event.format ? t(`eventFormat.${event.format}` as never) : null);

  return (
    <section aria-labelledby="next-event-title" className="relative flex items-start gap-[22px] pt-[21px]">
      <span data-line aria-hidden="true" className="absolute inset-x-0 top-0 h-[3px] origin-left bg-accent" />
      <p className="min-w-[62px] flex-none leading-[1.3] text-brand">
        <strong className="block font-record text-[46px] font-bold leading-none [&:lang(km)]:leading-[1.25]">{parts.day}</strong>
        <span className="block text-[14.5px] font-semibold">{parts.month}</span>
        <span className="block text-[14px] text-text-muted">{parts.year}</span>
      </p>
      <div className="min-w-0 flex-1">
        <p className="text-[14.5px] font-semibold text-text-heading">{t("nextEvent")}</p>
        <h2
          id="next-event-title"
          lang={langFor(post.title, locale) ?? undefined}
          className="mt-0.5 font-record text-[20px] font-bold leading-[1.3] [overflow-wrap:anywhere] [&:lang(km)]:leading-[1.6]"
        >
          <Link href={`/posts/${post.slug}`} className="post-title rounded-sm text-brand no-underline">
            {post.title}
          </Link>
        </h2>
        <p className="text-[14.5px] text-text-muted">
          {formatEventTime(event.startAt, locale)}
          {place && ` · ${place}`}
        </p>
        {isRegistrationOpen(event, now) && (
          <a
            href={event.registrationUrl!}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className={`${BUTTON_PRIMARY} mt-3 no-underline`}
          >
            {t("eventRegisterCta")}
            <span className="sr-only">
              : {post.title}. {t("eventExternalNote")}
            </span>
          </a>
        )}
      </div>
    </section>
  );
}
