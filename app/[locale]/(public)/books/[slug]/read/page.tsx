import type { Metadata } from "next";
import { decodeSlugParam } from "@/lib/slug";
import { notFound, redirect } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { audienceNotice, resolveBookAccess, type BookAccess } from "@/lib/books/audience";
import { institutionalAccessEnabled } from "@/lib/institutional/flag";
import { getMembershipViewer } from "@/lib/institutional/membership-server";
import { isMissingColumn } from "@/lib/db/missing-column";
import { unstable_cache } from "next/cache";
import { BOOK_ACCESS_TAG } from "@/lib/books/access-tag";
import { createServiceClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import { mapRowToBook } from "@/lib/books";
import { bookToCitationWork, hasCitableMetadata } from "@/lib/books/citation";
import { getReadingProgress } from "@/app/actions/reading-progress";
import PDFViewer from "@/components/ui/reader/PDFViewerClient";
import ReaderOpenPing from "@/components/ui/reader/ReaderOpenPing";
import ReaderViewportFill from "@/components/ui/reader/ReaderViewportFill";
import { localeAlternates, dropHreflangWhenNoindex } from "@/lib/seo/alternates";
import { getSiteConfig } from "@/lib/system-settings/config";
import { getTranslations } from "next-intl/server";

// Dedicated, chrome-light reading surface. The book detail page embeds the
// same viewer as a preview; long reading sessions belong here, where the
// viewer gets the whole viewport. The reader's own HUD carries the back link
// and the title, so this page adds no chrome of its own.

type ReadPageProps = {
  params: Promise<{ slug: string; locale: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
};

/**
 * `?page=N` — the reader's shareable position (§6). It names a destination,
 * not a preference, so the viewer lets it outrank both saved positions.
 *
 * Parsed here rather than in the client so a malformed value never reaches
 * the resume logic. An out-of-range page is clamped by the viewer once the
 * REAL page count is known; the `pages` column is metadata and can disagree
 * with the file, so it is not used to validate this.
 */
function parsePageParam(value: string | string[] | undefined): number | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
}

const getReadableBook = unstable_cache(
  async (slug: string) => {
    const supabase = createServiceClient();
    const COLUMNS =
      "id, title, slug, cover_color, cover_url, pages, department, isbn, publisher, language, published_at, verified_at, authors ( name, bio ), categories ( name )";
    const load = (columns: string) =>
      supabase
        .from("books")
        .select(columns)
        .eq("slug", slug)
        .eq("is_published", true)
        .maybeSingle();

    // allow_download (0131) drives whether the viewer offers a Download
    // action; file_access (0151) decides whether there is a viewer at all.
    // Asked for defensively: on a database without the columns the whole
    // select fails, and losing the reader entirely would be a far worse
    // outcome than falling back to the columns' defaults.
    //
    // audience_scope (0187) says who the reader is for. Each fallback drops
    // one column, and only when the database says it is MISSING — falling
    // back on any error would read a members-only book as public.
    let { data, error } = await load(`${COLUMNS}, allow_download, file_access, audience_scope`);
    if (isMissingColumn(error)) ({ data, error } = await load(`${COLUMNS}, allow_download, file_access`));
    if (isMissingColumn(error)) ({ data, error } = await load(COLUMNS));
    if (!data) return null;
    // The column list is built at runtime, so PostgREST's inferred row type is
    // no longer usable here.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = data as any;

    const { data: files } = await supabase
      .from("book_files")
      .select("id, format, file_url, file_size_kb")
      .eq("book_id", row.id);

    const mapped = mapRowToBook({ ...row, book_files: files ?? [], reviews: [] });
    return { ...mapped, dbId: row.id as string };
  },
  // v2: audience_scope (0187). An older entry lacks it and would read public.
  ["book-read-v2"],
  { revalidate: 3600, tags: ["books", BOOK_ACCESS_TAG] },
);


export async function generateMetadata({ params }: Pick<ReadPageProps, "params">): Promise<Metadata> {
  const { slug: rawSlug, locale } = await params;
  const slug = decodeSlugParam(rawSlug);
  const book = await getReadableBook(slug);
  if (!book) return {};
  // " — Read online" was English on /km too (AUDIT N2); the reader's own label.
  const t = await getTranslations({ locale, namespace: "reader" });
  return dropHreflangWhenNoindex({
    title: `${book.title} — ${t("readOnline")}`,
    // The canonical document is the book detail page; the reader is a view.
    alternates: localeAlternates(`/books/${slug}`, locale),
    robots: { index: false },
  });
}

export default async function BookReadPage({ params, searchParams }: ReadPageProps) {
  const [{ slug: rawSlug, locale }, query] = await Promise.all([params, searchParams]);
  // generateMetadata receives decoded params while the page body gets them
  // encoded — decodeSlugParam is idempotent, so normalize in both places.
  const slug = decodeSlugParam(rawSlug);
  const book = await getReadableBook(slug);
  if (!book || !book.pdfUrl) notFound();

  // Catalogue record only (0151): there is no reader for this book, and the
  // file route would refuse the viewer's fetch anyway. Sent to the detail
  // page rather than 404'd — that page carries the explanation and the
  // things the reader CAN do (request it, find a physical copy), and a bare
  // 404 on a bookmarked URL explains nothing.
  //
  // Only the FILE layer's refusal redirects here (no audience denial). A
  // members-only book (0187) is decided below, once we know who is asking.
  const accessInput = {
    file_access: book.fileAccess,
    allow_download: book.allowDownload,
    audience_scope: book.audienceScope,
    fileUrl: book.pdfUrl,
  };
  const neutral = resolveBookAccess(accessInput);
  if (!neutral.canReadOnline && neutral.audienceDenial === null) {
    redirect(`${locale === "km" ? "/km" : ""}/books/${slug}`);
  }

  // Reading is gated: the file API now requires an authenticated reader, so send
  // anonymous visitors to sign in (and back here) instead of rendering a viewer
  // whose PDF fetch would 401.
  const user = await getSessionUser();
  const prefix = locale === "km" ? "/km" : "";
  const requestedPage = parsePageParam(query.page);
  if (!user) {
    // Carry the requested page through sign-in: a student following a shared
    // citation to page 42 must land on page 42, not page 1, after logging in.
    const target = `${prefix}/books/${slug}/read${requestedPage ? `?page=${requestedPage}` : ""}`;
    redirect(`/auth/login?callbackUrl=${encodeURIComponent(target)}`);
  }

  // Members only (0187): the same question the file route asks on every
  // request, for this reader, read fresh. This page is UX — the file route is
  // the boundary — but a viewer whose every fetch would 403 is not a reader.
  let readAccess: BookAccess = neutral;
  if (neutral.membersOnly) {
    const enabled = institutionalAccessEnabled();
    readAccess = resolveBookAccess(accessInput, {
      viewer: enabled ? await getMembershipViewer(user) : { kind: "unavailable" },
      enabled,
    });
    if (!readAccess.canReadOnline) {
      return <MembersOnlyPanel access={readAccess} title={book.title} slug={slug} />;
    }
  }

  const fileSrc = `/api/books/${book.dbId}/file`;
  const [savedProgress, siteConfig] = await Promise.all([getReadingProgress(book.dbId), getSiteConfig()]);
  // The same metadata the book page's "Cite this book" uses — offered inside
  // the reader only when it can support a citation.
  const work = bookToCitationWork(book);
  const citation = hasCitableMetadata(work) ? { work, verified: !!book.verifiedAt } : null;

  return (
    <ReaderViewportFill>
      <ReaderOpenPing contentType="book" contentId={book.dbId} />
      <PDFViewer
        title={book.title}
        pdfUrl={fileSrc}
        bookId={book.dbId}
        totalPages={book.pages}
        initialProgressPct={savedProgress?.progressPct ?? 0}
        initialMaxProgressPct={savedProgress?.maxProgressPct ?? 0}
        initialProgressAt={savedProgress?.lastReadAt ?? null}
        initialServerPage={savedProgress?.lastPage ?? null}
        initialServerPageCount={savedProgress?.lastPageCount ?? null}
        requestedPage={requestedPage}
        // Library policy (0131), not a UI preference: the reader hides the
        // Download action for a read-online-only book. The refusal that
        // matters is the server's — /api/books/[slug]/download re-decides on
        // every request — but offering an action that would 403 is a worse
        // experience than not offering it.
        allowDownload={readAccess.canDownload}
        isLoggedIn={!!user}
        // Stamps this device's saved position with the account reading now, so
        // the next student to sign in on a shared machine is not resumed onto
        // the previous one's page (and does not autosave it as their own).
        accountId={user?.id ?? null}
        reportEmail={siteConfig.email}
        backHref={`${prefix}/books/${slug}`}
        citation={citation}
        layout="fill"
      />
    </ReaderViewportFill>
  );
}

/** What a reader who is not admitted to a members-only book sees instead of the viewer. */
async function MembersOnlyPanel({
  access,
  title,
  slug,
}: {
  access: BookAccess;
  title: string;
  slug: string;
}) {
  const t = await getTranslations("bookDetail");
  const notice = audienceNotice(access) ?? "closed";
  const linkClass =
    "inline-flex items-center justify-center rounded-xl border border-divider bg-bg-surface px-4 py-2 text-sm font-semibold text-text-body hover:bg-paper";
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col justify-center gap-4 px-6 py-16">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{t("membersOnly.badge")}</p>
      <h1 className="text-2xl font-bold text-text-heading">{title}</h1>
      <p className="text-base text-text-body">{t(`membersOnly.${notice}`)}</p>
      <div className="flex flex-wrap gap-3">
        {(notice === "membership" || notice === "pending" || notice === "inactive" || notice === "reverify") && (
          <Link href="/dashboard#institutional-membership-heading" className={linkClass}>
            {t("membersOnly.dashboardLink")}
          </Link>
        )}
        <Link href={`/books/${slug}`} className={linkClass}>
          {t("membersOnly.backToBook")}
        </Link>
      </div>
    </main>
  );
}
