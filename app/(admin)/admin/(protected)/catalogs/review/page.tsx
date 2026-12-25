// app/admin/catalogs/review/page.tsx
// The two language review queues of the Physical Library (docs/CATALOG-REVIEW.md):
// Khmer books (BK) and English & other languages (BKEN). One read of the
// catalogue and the review rows gives the counts of both queues AND the list of
// the chosen one, so they cannot disagree about a record.

import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CheckCircle2, CircleAlert, ClipboardCheck } from "lucide-react";
import { createServiceClient } from "@/lib/supabase/server";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { catalogReviewEnabled } from "@/lib/catalogs/review-flag";
import { loadProfileNames, loadReviewIndex } from "@/lib/catalogs/review-server";
import {
  REVIEW_QUEUES,
  claimState,
  matchesReviewQuery,
  parseReviewQuery,
  reviewCounts,
  reviewListHref,
  reviewQueryString,
  reviewRecordHref,
  sortQueue,
  statusOf,
  type ReviewRow,
} from "@/lib/catalogs/review";
import { openBlockingTasks, openTasks } from "@/lib/catalogs/review-tasks";
import { EmptyState, PageHeader } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import Pagination from "@/components/ui/core/Pagination";
import CatalogStats from "../_components/CatalogStats";
import CatalogTabs from "../_components/CatalogTabs";
import QueueTabs from "../_components/QueueTabs";
import ExportListButton from "./_components/ExportListButton";
import ReviewFilters from "./_components/ReviewFilters";
import ReviewListTable, { type ReviewListRow } from "./_components/ReviewListTable";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export default async function CatalogReviewPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!catalogReviewEnabled()) notFound();
  const { userId, can } = await requireRouteAccess("catalog.review");
  const canReview = can("catalog.review.transition");
  const canCards = can("catalog.create");
  const t = await getTranslations("adminCatalog.review");
  const tu = await getTranslations("adminCatalog.ui");
  const nf = numberFormat(await getLocale());

  const sp = (await searchParams) ?? {};
  const parsed = parseReviewQuery(sp);
  // The page always shows a queue: Khmer, unless the address names the other.
  const queue = parsed.language ?? "km";
  const query = { ...parsed, language: queue };
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : (sp[k] as string | undefined));
  const asked = Math.max(1, Number(one("page") ?? "1") || 1);
  const done = one("done") === "1";

  const supabase = createServiceClient();
  const index = await loadReviewIndex(supabase, null);

  if (!index.ok) {
    return (
      <div className="adm-page cat">
        <PageHeader title={t("title")} description={t("intro")} />
        <CatalogTabs active="review" canCards={canCards} />
        <p role="alert" className="cat-hint adm-word--bad">
          {index.missingTable ? t("missingTable") : t("loadFailed")}
        </p>
      </div>
    );
  }

  const rows = new Map<string, ReviewRow>();
  for (const item of index.items) if (item.review) rows.set(item.id, item.review);
  const counts = reviewCounts(index.items, rows);

  const now = new Date();
  const mine = index.items.filter((item) => claimState(item.review, userId, now) === "mine").length;
  const list = sortQueue(index.items, query.sort).filter((item) => matchesReviewQuery(item, query, userId, now));
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(asked, totalPages);
  const from = (page - 1) * PAGE_SIZE;
  const pageItems = list.slice(from, from + PAGE_SIZE);
  const ids = pageItems.map((i) => i.id);
  const [names, { data: covers }] = await Promise.all([
    loadProfileNames(supabase, pageItems.map((i) => (statusOf(i.review) === "verified" ? i.review?.reviewedBy : i.review?.assignedTo))),
    ids.length
      ? supabase.from("catalog_books").select("id, slug, cover_url, category").in("id", ids)
      : Promise.resolve({ data: [] as { id: string; slug: string; cover_url: string | null; category: string | null }[] }),
  ]);
  const coverOf = new Map((covers ?? []).map((c) => [c.id, c]));

  const sum = (key: "total" | "needsReview" | "inReview" | "verified" | "blocked") => counts.km[key] + counts.en[key];
  const all = index.items.length;
  const share = (n: number) => t("stats.share", { n: nf.format(all ? Math.round((n / all) * 100) : 0) });

  const tableRows = pageItems.map((item): ReviewListRow => {
    const status = statusOf(item.review);
    const claim = claimState(item.review, userId, now);
    const person = status === "verified" ? item.review?.reviewedBy : item.review?.assignedTo;
    const name = person ? (person === userId ? t("you") : names.get(person) ?? t("someoneElse")) : null;
    const open = openTasks(item.tasks);
    const words = [...open].sort((a, b) => Number(b.tier === "blocking") - Number(a.tier === "blocking")).map((x) => t(`task.${x.id}`));
    const shown = words.slice(0, 2).join(", ");
    const blocking = openBlockingTasks(item.tasks).length;
    const extra = coverOf.get(item.id);
    return {
      id: item.id,
      href: reviewRecordHref(item.id, query),
      title: item.title,
      author: item.author,
      cover: extra?.cover_url ?? null,
      seed: extra?.slug ?? item.id,
      category: extra?.category ?? null,
      callNumber: item.callNumber,
      isActive: item.isActive,
      status,
      version: item.review?.version ?? 0,
      claim,
      who:
        status === "blocked"
          ? item.review?.blockedReason ? t(`blockReason.${item.review.blockedReason}`) : null
          : claim === "stale" && name
            ? t("expired", { name })
            : name ?? (status === "needs_review" ? t("notTaken") : null),
      needs: words.length === 0 ? t("nothingLeft") : words.length > 2 ? t("andMore", { tasks: shown, n: nf.format(words.length - 2) }) : shown,
      required: blocking ? t("required", { count: blocking }) : null,
      duplicate: open.some((x) => x.id === "duplicate"),
    };
  });

  return (
    <div className="adm-page cat">
      <PageHeader
        title={t("title")}
        description={t("intro")}
        actions={
          <>
            {canReview && list[0] && (
              <Link href={reviewRecordHref(list[0].id, query)} className="adm-btn bg-brand">
                <ClipboardCheck aria-hidden="true" />
                {t("continueReview")}
              </Link>
            )}
            <ExportListButton queryString={reviewQueryString(query)} />
          </>
        }
      />
      <CatalogStats
        label={t("stats.label")}
        unknown={tu("unknown")}
        items={[
          { label: t("stats.records"), value: nf.format(all), note: t("stats.recordsNote") },
          { label: t("status.needs_review"), value: nf.format(sum("needsReview")), note: share(sum("needsReview")) },
          { label: t("status.in_review"), value: nf.format(sum("inReview")), note: t("stats.mine", { n: nf.format(mine) }) },
          { label: t("status.verified"), value: nf.format(sum("verified")), note: t("stats.verifiedNote") },
          { label: t("status.blocked"), value: nf.format(sum("blocked")), note: t("stats.blockedNote") },
        ]}
      />
      <CatalogTabs active="review" canCards={canCards} />
      <QueueTabs
        label={t("queuesAria")}
        active={queue}
        tabs={REVIEW_QUEUES.map((q) => {
          const c = counts[q];
          return {
            key: q,
            href: reviewListHref({ ...query, language: q }),
            label: t(`queue.${q}`),
            todo: t("toReview", { n: nf.format(c.needsReview + c.inReview) }),
            done: t("nVerified", { n: nf.format(c.verified) }),
            share: c.total ? c.verified / c.total : 0,
          };
        })}
      />

      {counts.noLanguage > 0 && (
        <p className="cat-warn">
          <CircleAlert aria-hidden="true" />
          <Link href="/admin/catalogs?need=nolang" className="cat-word-link">
            {t("noLanguage", { count: counts.noLanguage, n: nf.format(counts.noLanguage) })}
          </Link>
        </p>
      )}
      {done && (
        <p role="status" className="cat-warn cat-warn--ok">
          <CheckCircle2 aria-hidden="true" />
          {t("queueEnd")}
        </p>
      )}

      <ReviewFilters query={query} count={t("count", { count: list.length, n: nf.format(list.length) })} />

      {tableRows.length === 0 ? (
        <EmptyState title={t("emptyTitle")} description={t("emptyBody")} />
      ) : (
        <ReviewListTable
          queue={queue}
          queueLabel={t(`queue.${queue}`)}
          canReview={canReview}
          duplicatesHref={`/admin/catalogs/review/duplicates?language=${queue}`}
          rows={tableRows}
        />
      )}

      <div className="cat-pages">
        <Pagination
          variant="bar"
          currentPage={page}
          totalPages={totalPages}
          totalItems={list.length}
          pageSize={PAGE_SIZE}
          searchParams={{ ...Object.fromEntries(new URLSearchParams(reviewQueryString(query))), page: String(page) }}
          basePath="/admin/catalogs/review"
          formatNumber={(n) => nf.format(n)}
          summary={tu("range", { from: nf.format(from + 1), to: nf.format(from + pageItems.length), total: nf.format(list.length) })}
        />
      </div>
    </div>
  );
}
