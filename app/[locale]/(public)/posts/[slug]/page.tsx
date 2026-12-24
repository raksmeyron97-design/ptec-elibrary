import { Link } from "@/i18n/navigation";
import { decodeSlugParam } from "@/lib/slug";
import NextLink from "next/link";
import { createClient } from "@/lib/supabase/server";
import type { AppRole } from "@/lib/types/roles";
import { ADMIN_PANEL_ROLES, ADMIN_ROLES } from "@/lib/types/roles";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { organizationNode } from "@/lib/seo/org-nodes";
import { contributorNodes } from "@/lib/seo/contributor";
import { breadcrumbSchema } from "@/lib/seo/schema";
import Markdown, { extractToc, computeReadingTime } from "./Markdown";
import ViewTracker from "./ViewTracker";
import PostActions from "./PostActions";
import PostPhotos, { PhotoGallery, PhotoMosaic } from "./PostPhotos";
import RelatedPosts, { type RelatedPostRow } from "./RelatedPosts";
import CommentsSection from "./CommentsSection";
import TableOfContents from "./TableOfContents";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";
import PostEventPanel from "@/components/ui/posts/PostEventPanel";
import PostsMotion from "@/components/ui/posts/PostsMotion";
import { SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";
import { normalizeCategory } from "@/lib/admin/posts-shared";
import { eventColumnsAvailable } from "@/lib/posts-data";
import { langFor } from "@/lib/i18n/script";
import { SITE_URL } from "@/lib/seo/site";
import { localeAlternates } from "@/lib/seo/alternates";
import { buildOpenGraph, buildTwitter } from "@/lib/seo/open-graph";
import { postEventJsonLd, POSTS_FALLBACK_OG_IMAGE } from "@/lib/seo/posts-seo";
import type { EventFields } from "@/lib/posts/event-status";
import { formatPtecDate } from "@/lib/posts/event-status";
import { getTranslations } from "next-intl/server";
import { getOrgIdentity } from "@/lib/system-settings/config";
import { fitDescription, fitTitle } from "@/lib/seo/text-fit";
import { brandSuffixFor } from "@/lib/seo/brand";
import "@/components/ui/posts/posts.css";

// ── Row shapes ──────────────────────────────────────────────────────────────
// The detail SELECT is assembled at runtime (the event_* columns only exist
// once migration 0099 has applied), so supabase-js cannot infer the row type
// and hands back `unknown`. These interfaces are the contract that SELECT is
// written against; the single cast below is the one place types are asserted,
// which is what lets the rest of the page stay `any`-free.

interface PostAuthor {
  full_name: string | null;
  email: string | null;
  role: AppRole | null;
}

interface PostRow {
  id: string;
  title: string;
  slug: string;
  content: string | null;
  excerpt: string | null;
  cover_url: string | null;
  cover_urls: string[] | null;
  cover_meta: Record<string, { alt?: string | null }> | null;
  category: string;
  tags: string[] | null;
  is_published: boolean;
  views: number | null;
  like_count: number | null;
  save_count: number | null;
  created_at: string | null;
  updated_at: string | null;
  event_start_at?: string | null;
  event_end_at?: string | null;
  event_location?: string | null;
  event_format?: EventFields["format"];
  event_registration_url?: string | null;
  event_registration_deadline?: string | null;
  event_status_override?: EventFields["statusOverride"];
  author: PostAuthor | null;
}

interface MetadataPostRow {
  title: string;
  excerpt: string | null;
  cover_url: string | null;
  created_at: string | null;
  updated_at: string | null;
  author: Pick<PostAuthor, "full_name" | "email"> | null;
}

function authorName(
  author: Pick<PostAuthor, "full_name" | "email"> | null,
  fallback: string,
): string {
  return author?.full_name ?? author?.email ?? fallback;
}

/** The Photos section shows from the fourth photo on; the first three open the post. */
const PHOTOS_ON_TOP = 3;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>;
}): Promise<Metadata> {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const [t, org] = await Promise.all([
    getTranslations({ locale, namespace: "posts" }),
    getOrgIdentity(),
  ]);

  const supabase = await createClient();
  const { data } = await supabase
    .from("posts")
    .select("title, excerpt, cover_url, created_at, updated_at, author:profiles!author_id(full_name, email)")
    .eq("slug", slug)
    .single();
  const post = data as MetadataPostRow | null;

  if (!post) return { title: t("notFoundTitle") };

  const desc = post.excerpt ? fitDescription(post.excerpt, locale) : t("detailMetaFallback");

  const alternates = localeAlternates(`/posts/${slug}`, locale);
  const canonicalUrl = alternates.canonical;
  // No `?? POSTS_FALLBACK_OG_IMAGE`: buildOpenGraph owns the fallback, which
  // is the same asset, and folding it in early is what let a post with no
  // cover declare the site card `1200 x 630 alt="<post title>"`. Those
  // dimensions were asserted of ANY cover_url a post carried, which is only
  // true of the fallback.
  const openGraph = {
    ...buildOpenGraph({
      locale,
      org,
      title: post.title,
      description: desc,
      type: "article" as const,
      url: canonicalUrl,
      image: post.cover_url,
      imageAlt: post.title,
    }),
    publishedTime: post.created_at ?? undefined,
    modifiedTime: post.updated_at ?? post.created_at ?? undefined,
    authors: [authorName(post.author, org.libraryName)],
  };

  return {
    // Never cut the post's name; drop the brand if both do not fit (text-fit.ts).
    title: fitTitle(post.title, { locale, brandSuffix: brandSuffixFor(org, locale) }),
    description: desc,
    alternates,
    openGraph,
    twitter: buildTwitter({
      card: "summary_large_image",
      title: post.title,
      description: desc,
      images: openGraph.images,
    }),
  };
}

export default async function PostDetailPage({
  params,
}: {
  params: Promise<{ slug: string; locale: string }>;
}) {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const [t, tNav, org] = await Promise.all([
    getTranslations({ locale, namespace: "posts" }),
    getTranslations({ locale, namespace: "nav" }),
    getOrgIdentity(),
  ]);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // Two different questions, deliberately kept apart. `isAdmin` is "may this
  // viewer see the post before it is published, and wear the staff badge".
  // `canModerateComments` is "may they delete somebody else's comment", which
  // RLS restricts to public.is_admin() — admin / super_admin. Answering both
  // with ADMIN_PANEL_ROLES showed staff and librarians a delete control whose
  // write matched no rows and reported success.
  let isAdmin = false;
  let canModerateComments = false;
  if (user) {
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    const role = (profile?.role ?? "reader") as AppRole;
    isAdmin = ADMIN_PANEL_ROLES.includes(role);
    canModerateComments = ADMIN_ROLES.includes(role);
  }

  // Event columns only exist once migration 0099 is applied; selecting them
  // before that would 42703 the entire query and 404 the post. Probe first.
  // The select is typed as plain string so supabase-js skips literal-type
  // parsing of the dynamic column list.
  const withEvents = await eventColumnsAvailable();
  const detailSelect: string = `
      id, title, slug, content, excerpt, cover_url, cover_urls, cover_meta, category, tags,
      is_published, views, like_count, save_count, created_at, updated_at${withEvents ? `,
      event_start_at, event_end_at, event_location, event_format,
      event_registration_url, event_registration_deadline, event_status_override` : ""},
      author:profiles!author_id ( full_name, email, role )
    `;
  const { data, error: postError } = await supabase
    .from("posts")
    .select(detailSelect)
    .eq("slug", slug)
    .single();
  // The one asserted boundary — see the PostRow contract at the top of the file.
  const post = data as PostRow | null;

  if (postError) {
    console.error("[PostDetailPage] Supabase error for slug=%s:", slug, postError.message, postError.code);
  }
  if (!post || (!post.is_published && !isAdmin)) notFound();

  const author = authorName(post.author, org.libraryName);
  // Fetch user's like/save state for this post
  let initialLiked = false;
  let initialSaved = false;
  if (user) {
    const [likeRes, saveRes] = await Promise.all([
      supabase.from("post_likes").select("post_id").eq("post_id", post.id).eq("user_id", user.id).maybeSingle(),
      supabase.from("post_saves").select("post_id").eq("post_id", post.id).eq("user_id", user.id).maybeSingle(),
    ]);
    initialLiked = !!likeRes.data;
    initialSaved = !!saveRes.data;
  }

  const postTags: string[] = post.tags ?? [];

  const coverUrls: string[] =
    post.cover_urls && post.cover_urls.length > 0
      ? post.cover_urls
      : post.cover_url
        ? [post.cover_url]
        : [];

  const coverUrl = coverUrls[0] ?? null;

  const eventFields: EventFields | null =
    post.category === "Event" && post.event_start_at
      ? {
          startAt: post.event_start_at ?? null,
          endAt: post.event_end_at ?? null,
          location: post.event_location ?? null,
          format: post.event_format ?? null,
          registrationUrl: post.event_registration_url ?? null,
          registrationDeadline: post.event_registration_deadline ?? null,
          statusOverride: post.event_status_override ?? null,
        }
      : null;

  const categoryLabel = t(`category${normalizeCategory(post.category)}` as never);
  const readingTime = computeReadingTime(post.content ?? "");
  const toc = extractToc(post.content ?? "");
  // Formatted for the reader's locale in the library's timezone. This used to
  // be pinned to "km-KH" for everyone, so English pages carried Khmer dates.
  const publishedDate = formatPtecDate(post.created_at, locale);
  const viewCount = post.views ?? 0;
  const categoryHref = `/posts?category=${encodeURIComponent(post.category)}`;

  // Same subject first, then the newest of the rest, so a post in a small
  // category still leads somewhere.
  const relatedSelect: string = `id, title, slug, cover_url, cover_urls, category, created_at${withEvents ? ", event_start_at, event_end_at" : ""}`;
  const related = () =>
    supabase
      .from("posts")
      .select(relatedSelect)
      .eq("is_published", true)
      .eq("visibility", "public")
      .neq("id", post.id)
      .order("created_at", { ascending: false })
      .limit(3);
  const [{ data: sameCategory }, { data: others }] = await Promise.all([
    related().eq("category", post.category),
    related().neq("category", post.category),
  ]);
  const relatedRows = ([...(sameCategory ?? []), ...(others ?? [])] as unknown as RelatedPostRow[]).slice(0, 3);

  const { data: rawComments } = await supabase
    .from("post_comments")
    .select("id, body, created_at, user_id, parent_id, is_edited, author:profiles!user_id(full_name, email)")
    .eq("post_id", post.id)
    .eq("is_deleted", false)
    .order("created_at", { ascending: true });

  // PostgREST types embedded joins as arrays even when the relationship is
  // to-one; the runtime value here is a single author object (or null).
  type CommentRow = Omit<NonNullable<typeof rawComments>[number], "author"> & {
    author: { full_name: string | null; email: string | null } | null;
  };
  const initialComments = (rawComments ?? []) as unknown as CommentRow[];

  // NewsArticle rather than the generic Article: these are dated, datelined
  // items from an institution's newsroom, which is what the type describes and
  // what Google's Top stories / article rich results look for.
  const postSchema = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: post.title,
    description: post.excerpt || undefined,
    url: `${SITE_URL}/posts/${slug}`,
    image: coverUrls.length > 0 ? coverUrls : [POSTS_FALLBACK_OG_IMAGE],
    datePublished: post.created_at || undefined,
    dateModified: post.updated_at || post.created_at || undefined,
    inLanguage: locale,
    isAccessibleForFree: true,
    articleSection: categoryLabel,
    keywords: postTags.length > 0 ? postTags.join(", ") : undefined,
    wordCount: (post.content ?? "").trim().split(/\s+/).filter(Boolean).length || undefined,
    // A post byline is usually a staff member, but it can be the institution
    // ("PTEC Library"); typed by lib/seo/contributor.ts so that case becomes an
    // @id reference to #organization instead of a second institution node.
    author: contributorNodes(author, org).length > 0 ? contributorNodes(author, org) : undefined,
    // The institution, by reference. This was a fourth hand-rolled
    // EducationalOrganization node — and like the others it set `url` to the
    // LIBRARY origin, contradicting the site graph's real institution url on
    // the same page (docs/SEO-V3-AUDIT.md D-2). The logo is kept: it is the
    // publisher image Article consumers look for.
    publisher: {
      ...organizationNode(org),
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/logo.png`,
      },
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${SITE_URL}/posts/${slug}`,
    },
  };

  // Breadcrumb labels are the reader's, not hardcoded English — the trail is
  // rendered visibly below and mirrored into BreadcrumbList structured data.
  const postBreadcrumbSchema = breadcrumbSchema([
    { name: tNav("home"), path: "/" },
    { name: t("title"), path: "/posts" },
    { name: post.title },
  ], { locale });

  // An Event-category post is described by schema.org/Event; everything else
  // stays a schema.org/Article. Only one primary node is emitted.
  const eventSchema = eventFields
    ? postEventJsonLd({
        org: await getOrgIdentity(),
        event: eventFields,
        title: post.title,
        description: post.excerpt,
        url: `${SITE_URL}/posts/${slug}`,
        image: coverUrl,
      })
    : null;

  const photos = [...new Set(coverUrls)].map((url) => ({ url, alt: post.cover_meta?.[url]?.alt?.trim() ?? "" }));
  const hasPhotoSection = photos.length > PHOTOS_ON_TOP;
  const contents = [
    ...toc.map((entry) => ({ ...entry, lang: langFor(entry.text, locale) ?? undefined })),
    ...(hasPhotoSection ? [{ id: "post-photos", text: t("galleryTitle") }] : []),
    { id: "post-comments", text: t("commentsHeading") },
  ];

  return (
    <div className="posts-page min-h-screen bg-bg-app">
      <PageJsonLd nodes={[eventSchema ?? postSchema, postBreadcrumbSchema]} />
      <ViewTracker postId={post.id} />
      <PostsMotion />

      <PostPhotos photos={photos}>
        <div className="page-container pb-16 pt-6">
          {/* Mirrors the BreadcrumbList JSON-LD above; the last step, this
              post, is the <h1> right below it. */}
          <BreadcrumbNav className="flex flex-wrap items-center gap-2 text-[14px] text-text-muted">
            <Link href="/" className="rounded-sm transition-colors hover:text-brand hover:underline">
              {tNav("home")}
            </Link>
            <span aria-hidden="true">/</span>
            <Link href="/posts" className="rounded-sm transition-colors hover:text-brand hover:underline">
              {t("title")}
            </Link>
          </BreadcrumbNav>

          <article>
            <header className="mt-7">
              <p className="flex flex-wrap items-center gap-x-1.5 text-[14.5px] text-text-muted">
                <Link
                  href={categoryHref}
                  aria-label={t("browseCategory", { category: categoryLabel })}
                  className="rounded-sm font-semibold text-brand hover:underline"
                >
                  {categoryLabel}
                </Link>
                <span aria-hidden="true">·</span>
                <span>{publishedDate}</span>
                {!post.is_published && (
                  <>
                    <span aria-hidden="true">·</span>
                    <strong className="font-semibold text-warning">{t("draftPreview")}</strong>
                  </>
                )}
                {isAdmin && (
                  <>
                    <span aria-hidden="true">·</span>
                    <NextLink href={`/admin/posts/edit/${post.id}`} className="rounded-sm font-semibold text-brand hover:underline">
                      {t("editPost")}
                    </NextLink>
                  </>
                )}
              </p>
              <h1
                lang={langFor(post.title, locale) ?? undefined}
                className="post-head mt-1.5 font-record text-[clamp(26px,3.7vw,44px)] font-bold leading-[1.2] text-brand [overflow-wrap:anywhere] [text-wrap:pretty] [&:lang(km)]:leading-[1.5]"
              >
                {post.title}
              </h1>
              {post.excerpt && (
                <p
                  lang={langFor(post.excerpt, locale) ?? undefined}
                  className="post-head-2 mt-3 text-[clamp(17px,1.5vw,19px)] leading-[1.7] text-text-body [&:lang(km)]:leading-[1.85]"
                >
                  {post.excerpt}
                </p>
              )}
              <div className="relative mt-3.5 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
                <p className="text-[14.5px] text-text-muted">
                  {t("byAuthor", { name: author })} · {t("minRead", { minutes: readingTime })}
                  {viewCount > 0 && ` · ${t("viewCount", { count: viewCount })}`}
                </p>
                <PostActions
                  postId={post.id}
                  postTitle={post.title}
                  initialLikeCount={post.like_count ?? 0}
                  initialSaveCount={post.save_count ?? 0}
                  initialLiked={initialLiked}
                  initialSaved={initialSaved}
                />
              </div>
            </header>

            <PhotoMosaic />

            <div className="mt-9 grid grid-cols-1 items-start gap-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-16">
              <aside
                className={`flex flex-col gap-6 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:[scrollbar-width:thin] ${eventFields ? "" : "max-lg:hidden"}`}
              >
                {eventFields && <PostEventPanel event={eventFields} title={post.title} />}
                <TableOfContents toc={contents} />
              </aside>

              <div className="min-w-0">
                <div lang={langFor(post.content, locale) ?? undefined} className="prose-content">
                  <Markdown content={post.content ?? ""} />
                </div>

                {postTags.length > 0 && (
                  <p className="mt-7 text-[15px] leading-[1.9] text-text-body">
                    <strong className="font-semibold text-text-heading">{t("tagsLabel")}</strong>{" "}
                    {postTags.map((tag, i) => (
                      <span key={tag}>
                        {i > 0 && ", "}
                        <Link
                          href={`/posts?q=${encodeURIComponent(tag)}`}
                          rel="nofollow"
                          lang={langFor(tag, locale) ?? undefined}
                          className="rounded-sm text-brand hover:underline"
                        >
                          {tag}
                        </Link>
                      </span>
                    ))}
                  </p>
                )}

                {hasPhotoSection && (
                  <section aria-labelledby="post-photos" className="mt-11 border-t border-divider pt-8">
                    <div className="flex items-baseline justify-between gap-4">
                      <h2 id="post-photos" className={`${SECTION_HEADING_LATIN_FIRST} scroll-mt-24`}>
                        {t("galleryTitle")}
                      </h2>
                      <span className="text-[14.5px] tabular-nums text-text-muted">
                        {t("photoCount", { count: photos.length })}
                      </span>
                    </div>
                    <PhotoGallery headingId="post-photos" />
                  </section>
                )}

                <CommentsSection
                  postId={post.id}
                  postSlug={slug}
                  initialComments={initialComments}
                  currentUserId={user?.id ?? null}
                  canModerate={canModerateComments}
                />
              </div>
            </div>
          </article>

          <RelatedPosts posts={relatedRows} locale={locale} />
        </div>
      </PostPhotos>
    </div>
  );
}
