import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import BackTrail from "@/components/admin/insights/BackTrail";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import Pagination from "@/components/ui/core/Pagination";
import { Nothing, SectionHead } from "@/components/admin/insights/parts";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { pagedScan } from "@/lib/db/paged-scan";
import { isRightsBasis } from "@/lib/books/rights";
import { rightsReviewRank } from "@/lib/books/rights-draft";
import RightsReviewRow, { type UIRightsRow } from "./_components/RightsReviewRow";
import BulkConfirmRights from "./_components/BulkConfirmRights";
import GenerateRightsDrafts from "./_components/GenerateRightsDrafts";
import "@/app/admin-insights.css";

// The private rights-basis review (migration 0174, SEO audit 2026-10 WI-5).
// A rule drafts; a librarian confirms — one book, or an explicitly filtered
// set whose count the dialog states. Nothing here is public, and nothing on
// this page changes what a reader can do: that is a separate, later decision.
export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const PAGE = "/admin/data-quality/rights";

type Row = {
  book_id: string;
  basis: string | null;
  draft_basis: string | null;
  draft_source: string | null;
  evidence: string | null;
  reviewed_at: string | null;
  books: {
    title: string | null;
    slug: string | null;
    cover_url: string | null;
    publisher: string | null;
    isbn: string | null;
    is_published: boolean | null;
    authors: { name: string | null } | null;
  } | null;
};

type SP = { view?: string; draft?: string; source?: string; page?: string };

function hrefWith(sp: SP, patch: Partial<SP>): string {
  const next = { ...sp, ...patch };
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(next)) if (v) qs.set(k, v);
  const s = qs.toString();
  return s ? `${PAGE}?${s}` : PAGE;
}

export default async function RightsReviewPage({ searchParams }: { searchParams: Promise<SP> }) {
  // The guard first: nothing is read for someone the registry refuses.
  const { supabase, can } = await requireRouteAccess("books.rights");
  const [sp, t, tq, locale] = await Promise.all([
    searchParams,
    getTranslations("adminDataQuality.rights"),
    getTranslations("adminDataQuality"),
    getLocale(),
  ]);
  const nf = numberFormat(locale);
  const canReview = can("books.rights.review");

  const [rights, bookCount] = await Promise.all([
    pagedScan<Row>(
      (from, to) =>
        supabase
          .from("book_rights")
          .select(
            "book_id, basis, draft_basis, draft_source, evidence, reviewed_at, books(title, slug, cover_url, publisher, isbn, is_published, authors(name))",
          )
          .order("book_id")
          .range(from, to),
      50_000,
    ),
    // Ids, not a count query: published-count queries over books live in the
    // stats layer only (lib/resource-stats-consistency.test.ts), and this page
    // needs "books with no draft yet", which is not a collection statistic.
    pagedScan<{ id: string }>((from, to) => supabase.from("books").select("id").order("id").range(from, to), 50_000),
  ]);

  const view = sp.view === "reviewed" ? "reviewed" : "unreviewed";
  const draft = isRightsBasis(sp.draft) ? sp.draft : undefined;
  const source = sp.source && /^rule:[a-z_]{1,40}$/.test(sp.source) ? sp.source : undefined;

  const unreviewed = rights.data.filter((r) => r.basis === null);
  const reviewed = rights.data.filter((r) => r.basis !== null);
  const drafted = new Set(rights.data.map((r) => r.book_id));
  const undrafted = bookCount.error ? null : bookCount.data.filter((b) => !drafted.has(b.id)).length;

  // The bulk sets: unreviewed rows grouped by (draft basis, rule).
  const groups = new Map<string, { draftBasis: string; source: string; count: number }>();
  for (const r of unreviewed) {
    if (!r.draft_basis || !r.draft_source) continue;
    const key = `${r.draft_basis}|${r.draft_source}`;
    const g = groups.get(key) ?? { draftBasis: r.draft_basis, source: r.draft_source, count: 0 };
    g.count++;
    groups.set(key, g);
  }

  const list = (view === "reviewed" ? reviewed : unreviewed)
    .filter((r) => !draft || r.draft_basis === draft)
    .filter((r) => !source || r.draft_source === source)
    .sort(
      (a, b) =>
        rightsReviewRank(a.books?.title) - rightsReviewRank(b.books?.title) ||
        (a.books?.title ?? "").localeCompare(b.books?.title ?? "") ||
        a.book_id.localeCompare(b.book_id),
    );
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(sp.page) || 1), totalPages);
  const rows: UIRightsRow[] = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => ({
    bookId: r.book_id,
    title: r.books?.title ?? "–",
    coverUrl: r.books?.cover_url ?? null,
    slug: r.books?.slug ?? null,
    publisher: r.books?.publisher ?? null,
    author: r.books?.authors?.name ?? null,
    isbn: r.books?.isbn ?? null,
    published: Boolean(r.books?.is_published),
    basis: r.basis,
    draftBasis: r.draft_basis,
    draftSource: r.draft_source,
    evidence: r.evidence,
  }));

  return (
    <div className="adm-page ains">
      <PageHeader
        breadcrumb={<BackTrail href="/admin/data-quality" label={tq("title")} />}
        title={t("title")}
        description={t("subtitle")}
        actions={canReview && undrafted !== null && undrafted > 0 ? <GenerateRightsDrafts pending={undrafted} /> : undefined}
      />

      {(rights.error || bookCount.error) && (
        <p role="alert" className="ains-note ains-note--bad">
          {t("errorFailed")}
        </p>
      )}

      <PageTabs
        label={t("viewsLabel")}
        active={view}
        format={(n) => nf.format(n)}
        tabs={(["unreviewed", "reviewed"] as const).map((v) => ({
          key: v,
          label: t(`view.${v}`),
          count: v === "unreviewed" ? unreviewed.length : reviewed.length,
          href: hrefWith({}, { view: v === "unreviewed" ? undefined : v }),
        }))}
      />
      <p className="ains-note">{t("privateNote")}</p>

      {view === "unreviewed" && groups.size > 0 && (
        <section aria-labelledby="rights-sets" className="pt-5">
          <SectionHead id="rights-sets" title={t("setsTitle")} />
          <ul className="ains-list">
            {[...groups.values()]
              .sort((a, b) => b.count - a.count)
              .map((g) => (
                <li key={`${g.draftBasis}|${g.source}`}>
                  <Link href={hrefWith({}, { draft: g.draftBasis, source: g.source })} className="ains-rank-name">
                    <b>{t(`basis.${g.draftBasis}`)}</b>
                    <small className="adm-meta block">{t(`source.${g.source.replace("rule:", "")}`)}</small>
                  </Link>
                  <b className="tabular-nums">{nf.format(g.count)}</b>
                  {canReview && g.draftBasis !== "unknown" && (
                    <BulkConfirmRights draftBasis={g.draftBasis} source={g.source} count={g.count} />
                  )}
                </li>
              ))}
          </ul>
        </section>
      )}

      {(draft || source) && (
        <p className="ains-status">
          {t("filtered", { count: list.length })}
          <Link href={hrefWith({ view: sp.view }, {})} className="adm-link">
            {t("clearFilter")}
          </Link>
        </p>
      )}

      {rows.length === 0 ? (
        <Nothing title={view === "unreviewed" ? t("empty.unreviewed") : t("empty.reviewed")}>{undrafted ? t("empty.undrafted", { count: undrafted }) : null}</Nothing>
      ) : (
        <ul className="ains-review">
          {rows.map((row) => (
            <RightsReviewRow key={row.bookId} row={row} />
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <div className="ains-pager">
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            totalItems={list.length}
            pageSize={PAGE_SIZE}
            searchParams={sp}
            basePath={PAGE}
          />
        </div>
      )}
    </div>
  );
}
