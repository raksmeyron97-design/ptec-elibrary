import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";
import PostCard from "@/components/ui/posts/PostCard";
import { normalizeCategory } from "@/lib/admin/posts-shared";
import type { PostListItem } from "@/lib/posts-data";

/** The columns the detail page selects for its related-posts query. */
export interface RelatedPostRow {
  id: string;
  title: string;
  slug: string;
  cover_url: string | null;
  cover_urls: string[] | null;
  category: string;
  created_at: string | null;
  event_start_at?: string | null;
  event_end_at?: string | null;
}

/**
 * "More news": three posts to go on to, as the listing's own <PostCard>, so
 * the two pages cannot drift apart.
 */
export default async function RelatedPosts({
  posts,
  locale,
}: {
  posts: RelatedPostRow[];
  locale: string;
}) {
  const t = await getTranslations({ locale, namespace: "posts" });
  if (posts.length === 0) return null;

  // PostCard reads the listing's normalized shape. An event row carries its
  // dates and nothing else about the event: the card shows no more than that.
  const items: PostListItem[] = posts.map((row) => ({
    id: row.id,
    title: row.title,
    slug: row.slug,
    category: normalizeCategory(row.category),
    excerpt: null,
    coverUrl: row.cover_urls?.[0] ?? row.cover_url ?? null,
    coverAlt: null,
    author: "",
    publishedAt: row.created_at,
    featured: false,
    event: row.event_start_at
      ? {
          startAt: row.event_start_at,
          endAt: row.event_end_at ?? null,
          location: null,
          format: null,
          registrationUrl: null,
          registrationDeadline: null,
          statusOverride: null,
        }
      : null,
  }));

  return (
    <section aria-labelledby="related-posts-heading" className="mt-14 border-t border-divider pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="related-posts-heading" className={SECTION_HEADING_LATIN_FIRST}>
          {t("moreNews")}
        </h2>
        <Link href="/posts" className="focus-field inline-flex min-h-11 items-center rounded-sm text-[15px] font-semibold text-brand hover:underline">
          {t("allNews")}
        </Link>
      </div>
      <ul className="mt-5 grid list-none grid-cols-1 gap-x-8 gap-y-9 md:grid-cols-3">
        {items.map((post) => (
          <li key={post.id} data-rise className="min-w-0">
            <PostCard post={post} eventStatus={null} locale={locale} />
          </li>
        ))}
      </ul>
    </section>
  );
}
