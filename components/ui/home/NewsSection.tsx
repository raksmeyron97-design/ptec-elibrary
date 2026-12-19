// components/ui/home/NewsSection.tsx
//
// Section 8 of the homepage: "Latest from the library". The newest published
// post as the lead (a 16:10 photo, its category and date in gold, title and
// excerpt), the next two as 4:3 photographs, and the rest as hairline rows.
//
// Posts come from getLatestPostsCached() (status = published, newest first).
// Dates are the library's own (formatPtecDate, Asia/Phnom_Penh) and are
// absolute: the page is cached, so "3 days ago" computed at render time would
// be wrong by the time it was read. A post with no cover gets a plain navy
// panel with the college seal, never a placeholder colour per title.

import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { AboutArrowLink } from "@/components/about/actions";
import { GOLD } from "@/components/about/primitives";
import { getLatestPostsCached, type LatestPostCardRow } from "@/lib/home-data";
import { formatPtecDate } from "@/lib/posts/event-status";
import { isKhmer } from "@/lib/home/layout";
import { ROW, ROW_LINK } from "./explore-kit";
import { HomeSection, SectionHead, keyWord } from "./kit";

type CategoryKey = "categoryResearch" | "categoryAnnouncement" | "categoryEvent" | "categoryJournal" | "categoryOther";
const CATEGORY: Record<string, CategoryKey> = {
  Research: "categoryResearch",
  Announcement: "categoryAnnouncement",
  Event: "categoryEvent",
  Journal: "categoryJournal",
};

function titleProps(title: string) {
  const km = isKhmer(title);
  return { lang: km ? "km" : undefined, km };
}

/** The photo of a post, or the seal on navy when it has none. Decorative:
 *  the title beside it is the link's name. */
function Cover({ post, sizes, priority = false }: { post: LatestPostCardRow; sizes: string; priority?: boolean }) {
  return post.coverUrl ? (
    <Image src={post.coverUrl} alt="" fill sizes={sizes} priority={priority} className="object-cover" />
  ) : (
    <span className="flex h-full w-full items-center justify-center bg-plate">
      <Image src="/home/ptec-seal-white.webp" alt="" width={512} height={512} sizes="96px" className="w-24 opacity-20" />
    </span>
  );
}

export default async function NewsSection() {
  const posts = await getLatestPostsCached();
  if (posts.length === 0) return null;
  const [t, tPage, tPosts, locale] = await Promise.all([
    getTranslations("home"),
    getTranslations("homePage"),
    getTranslations("posts"),
    getLocale(),
  ]);
  const meta = (post: LatestPostCardRow) => {
    const date = formatPtecDate(post.createdAt, locale);
    const category = tPosts(CATEGORY[post.category] ?? "categoryOther");
    return date ? `${category} · ${date}` : category;
  };

  const [lead, ...rest] = posts;
  const pictured = rest.slice(0, 2);
  const listed = rest.slice(2);
  const leadTitle = titleProps(lead.title);

  return (
    <HomeSection headingId="news-title">
      <SectionHead
        headingId="news-title"
        eyebrow={tPage("newsEyebrow")}
        title={tPage.rich("newsTitleRich", { k: keyWord })}
        action={<AboutArrowLink href="/posts">{t("viewAllPosts")}</AboutArrowLink>}
      />

      <div className="grid gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-14">
        {/* ── The lead post ── */}
        <Link href={`/posts/${lead.slug}`} prefetch={false} className="group reveal block min-w-0 no-underline">
          <span className="hm-zoom relative block aspect-[16/10] overflow-clip rounded-2xl bg-bg-surface">
            <Cover post={lead} sizes="(max-width: 1023px) 100vw, 720px" />
          </span>
          <span className={`${GOLD} mt-5 block text-[14px] font-semibold`}>{meta(lead)}</span>
          <span
            lang={leadTitle.lang}
            className={`about-title about-wrap mt-2 block font-record text-[24px] font-semibold text-text-heading group-hover:text-brand lg:text-[30px] ${
              leadTitle.km ? "font-kh leading-[1.5]" : "leading-[1.2]"
            }`}
          >
            {lead.title}
          </span>
          {lead.excerpt && (
            <span className="about-copy about-wrap mt-3 line-clamp-3 block text-[16px] leading-[1.75] text-text-body">
              {lead.excerpt}
            </span>
          )}
        </Link>

        <div className="min-w-0">
          {/* ── The next two, with their photographs ── */}
          {pictured.length > 0 && (
            <ul className="hm-stagger grid gap-6 sm:grid-cols-2">
              {pictured.map((post) => {
                const title = titleProps(post.title);
                return (
                  <li key={post.id}>
                    <Link href={`/posts/${post.slug}`} prefetch={false} className="group block no-underline">
                      <span className="hm-zoom relative block aspect-[4/3] overflow-clip rounded-xl bg-bg-surface">
                        <Cover post={post} sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 300px" />
                      </span>
                      <span className={`${GOLD} mt-3 block text-[13px] font-semibold`}>{meta(post)}</span>
                      <span
                        lang={title.lang}
                        className={`about-wrap mt-1.5 line-clamp-3 block text-[16px] font-semibold text-text-heading group-hover:text-brand ${
                          title.km ? "font-kh leading-[1.6]" : "leading-[1.4]"
                        }`}
                      >
                        {post.title}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          {/* ── The rest, as rows ── */}
          {listed.length > 0 && (
            <ul className="mt-8">
              {listed.map((post) => {
                const title = titleProps(post.title);
                return (
                  <li key={post.id} className={ROW}>
                    <Link href={`/posts/${post.slug}`} prefetch={false} className={`${ROW_LINK} min-w-0`}>
                      <span
                        lang={title.lang}
                        className={`about-wrap line-clamp-2 block text-[16px] font-semibold ${
                          title.km ? "font-kh leading-[1.6]" : "leading-[1.4]"
                        }`}
                      >
                        {post.title}
                      </span>
                      <span className={`${GOLD} mt-1 block text-[13px] font-semibold`}>{meta(post)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </HomeSection>
  );
}
