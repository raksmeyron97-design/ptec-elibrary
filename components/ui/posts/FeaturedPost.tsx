// Deliberately NOT a client component — see the note in PostCard.tsx for why
// (pure presentation, and keeping Intl date formatting server-side avoids a
// real hydration mismatch some headless/minimal browsers hit on km-KH).
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { useTranslations } from "next-intl";
import type { PostListItem } from "@/lib/posts-data";
import type { EventStatus } from "@/lib/posts/event-status";
import { formatEventDateRange, formatPtecDate } from "@/lib/posts/event-status";
import { langFor } from "@/lib/i18n/script";
import { ArrowRightIcon } from "./icons";
import PostPhoto from "./PostPhoto";

/**
 * The lead story: a large photo on the left, the words on the right, with
 * `aside` (the next event) at the foot of the words so the column runs from
 * the photo's top edge to its bottom one.
 */
export default function FeaturedPost({
  post,
  eventStatus,
  locale,
  aside,
}: {
  post: PostListItem;
  eventStatus: EventStatus | null;
  locale: string;
  aside?: ReactNode;
}) {
  const t = useTranslations("posts");
  const date = post.event
    ? formatEventDateRange(post.event.startAt, post.event.endAt, locale)
    : formatPtecDate(post.publishedAt, locale);

  return (
    <div className="grid gap-x-12 gap-y-5 md:gap-y-8 lg:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)]">
      <Link href={`/posts/${post.slug}`} tabIndex={-1} aria-hidden="true" className="block self-start">
        <PostPhoto src={post.coverUrl} priority settle sizes="(max-width: 1023px) 100vw, 760px" />
      </Link>
      <div className="flex min-w-0 flex-col justify-between gap-8">
        <article>
            <p className="text-[14.5px] text-text-muted">
              <strong className="font-semibold text-brand">{t("featuredBadge")}</strong>
              {" · "}
              {t(`category${post.category}` as never)} · {date}
              {eventStatus && eventStatus !== "ended" && ` · ${t(`eventStatus.${eventStatus}` as never)}`}
            </p>
            <h2
              lang={langFor(post.title, locale) ?? undefined}
              className="mt-2 font-record text-[clamp(24px,2.7vw,37px)] font-bold leading-[1.18] [overflow-wrap:anywhere] [&:lang(km)]:leading-[1.5]"
            >
              <Link href={`/posts/${post.slug}`} className="post-title rounded-sm text-brand no-underline">
                {post.title}
              </Link>
            </h2>
            {post.excerpt && (
              <p
                lang={langFor(post.excerpt, locale) ?? undefined}
                className="mt-3 line-clamp-4 text-[17px] leading-[1.7] text-text-body [&:lang(km)]:leading-[1.8]"
              >
                {post.excerpt}
              </p>
            )}
            <Link
              href={`/posts/${post.slug}`}
              // Same destination as the title just above it.
              aria-label={`${t("readPost")}: ${post.title}`}
              className="post-go focus-field mt-2 inline-flex min-h-11 items-center gap-2 rounded-sm font-semibold text-brand no-underline hover:underline"
            >
              {t("readPost")}
              <ArrowRightIcon className="size-[17px]" />
            </Link>
        </article>
        {aside}
      </div>
    </div>
  );
}
