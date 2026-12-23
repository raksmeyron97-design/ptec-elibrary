// Deliberately NOT a client component: this card is pure presentation (a link
// with CSS-only hover states), and `useTranslations` from "next-intl" works
// here without "use client" (see Pagination.tsx for the same pattern). Staying
// server-rendered also means the event/publish dates below — Intl-formatted in
// Asia/Phnom_Penh — are computed once with Node's full ICU data and never
// re-run in the browser. Some headless/minimal Chromium builds ship without
// Khmer ICU data and silently fall back to English, which caused a real
// hydration mismatch when this used to be a client component calling
// useLocale() + Intl itself.
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import type { PostListItem } from "@/lib/posts-data";
import type { EventStatus } from "@/lib/posts/event-status";
import { formatEventDateRange, formatPtecDate } from "@/lib/posts/event-status";
import { langFor } from "@/lib/i18n/script";
import PostPhoto from "./PostPhoto";

/**
 * One post: its photo, what it is and when, its title. No box around it.
 *
 * One link, the title's, stretched over the whole card, so a keyboard or
 * screen-reader user meets each post once. `row` lays it out as a thumbnail
 * beside the title on a phone, for the long listing.
 */
export default function PostCard({
  post,
  eventStatus,
  locale,
  priority = false,
  row = false,
}: {
  post: PostListItem;
  eventStatus: EventStatus | null;
  locale: string;
  priority?: boolean;
  row?: boolean;
}) {
  const t = useTranslations("posts");
  const date = post.event
    ? formatEventDateRange(post.event.startAt, post.event.endAt, locale)
    : formatPtecDate(post.publishedAt, locale);

  return (
    <article className={`post-card relative ${row ? "max-md:grid max-md:grid-cols-[112px_minmax(0,1fr)] max-md:gap-4 max-md:py-[18px]" : ""}`}>
      <PostPhoto
        src={post.coverUrl}
        alt={post.coverAlt ?? ""}
        priority={priority}
        sizes={`(max-width: 767px) ${row ? "112px" : "100vw"}, (max-width: 1023px) 50vw, 440px`}
        className="self-start"
      />
      <div className={`min-w-0 ${row ? "md:mt-3.5" : "mt-3.5"}`}>
        <p className="text-[14px] text-text-muted">
          {t(`category${post.category}` as never)} · {date}
          {/* "Ended" is what a past date already says. */}
          {eventStatus && eventStatus !== "ended" && (
            <strong className={`font-semibold ${eventStatus === "cancelled" ? "text-danger" : "text-brand"}`}>
              {" · "}
              {t(`eventStatus.${eventStatus}` as never)}
            </strong>
          )}
        </p>
        <h3
          lang={langFor(post.title, locale) ?? undefined}
          className={`mt-1 font-record font-bold leading-[1.3] [overflow-wrap:anywhere] [&:lang(km)]:leading-[1.6] ${row ? "text-[17px] md:text-[21px]" : "text-[20px]"}`}
        >
          <Link href={`/posts/${post.slug}`} className="post-title rounded-sm text-brand no-underline after:absolute after:inset-0">
            {post.title}
          </Link>
        </h3>
        {post.excerpt && (
          <p
            lang={langFor(post.excerpt, locale) ?? undefined}
            className={`mt-1.5 text-[15.5px] leading-[1.75] text-text-body ${row ? "hidden md:line-clamp-2" : "line-clamp-2"}`}
          >
            {post.excerpt}
          </p>
        )}
      </div>
    </article>
  );
}
