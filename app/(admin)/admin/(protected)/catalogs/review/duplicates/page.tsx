// app/admin/catalogs/review/duplicates/page.tsx
// Possible duplicates in one language queue (docs/CATALOG-REVIEW.md, Slice 6).
// The groups are the library's one grouping (lib/admin/duplicates.ts) over the
// whole catalogue; a group is listed in a queue when any of its records is in
// it, and shows every member whatever its language. High and medium groups put
// a task on their records; low groups (a title alone, a prefix) are shown only
// when asked for, and never create work.

import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ClipboardCheck } from "lucide-react";
import { createServiceClient } from "@/lib/supabase/server";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { catalogReviewEnabled } from "@/lib/catalogs/review-flag";
import { loadReviewIndex, summariseCopies } from "@/lib/catalogs/review-server";
import {
  DEFAULT_REVIEW_QUERY,
  REVIEW_QUEUES,
  REVIEW_SEARCH_MAX,
  isReviewQueue,
  reviewListHref,
  reviewQueueOf,
  reviewRecordHref,
} from "@/lib/catalogs/review";
import { TASK_CONFIDENCES } from "@/lib/catalogs/review-tasks";
import { EmptyState, PageHeader } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import Pagination from "@/components/ui/core/Pagination";
import CatalogStats from "../../_components/CatalogStats";
import CatalogTabs from "../../_components/CatalogTabs";
import QueueTabs from "../../_components/QueueTabs";
import DuplicateFilters from "./_components/DuplicateFilters";
import DuplicateGroupCard, { type DuplicateRecord } from "./_components/DuplicateGroupCard";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const STRENGTHS = ["high", "medium", "low"] as const;

type Extra = {
  id: string;
  slug: string;
  cover_url: string | null;
  category: string | null;
  publisher: string | null;
  koha_biblio_id: number | null;
  catalog_copies: { status: string | null; shelf_location: string | null }[] | null;
};

export default async function CatalogDuplicatesPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!catalogReviewEnabled()) notFound();
  const { can } = await requireRouteAccess("catalog.review.duplicates");
  const canReview = can("catalog.review.transition");
  const canCards = can("catalog.create");
  const t = await getTranslations("adminCatalog.duplicates");
  const tr = await getTranslations("adminCatalog.review");
  const tu = await getTranslations("adminCatalog.ui");
  const nf = numberFormat(await getLocale());

  const sp = (await searchParams) ?? {};
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]?.[0] : (sp[k] as string | undefined));
  const lang = one("language");
  const language = isReviewQueue(lang) ? lang : "km";
  const strength = STRENGTHS.find((s) => s === one("strength")) ?? "";
  // Asking for weak hints only is asking to see them.
  const showAll = one("signals") === "all" || strength === "low";
  const showResolved = one("resolved") === "1";
  const q = (one("q") ?? "").trim().slice(0, REVIEW_SEARCH_MAX);
  const asked = Math.max(1, Number(one("page") ?? "1") || 1);

  const supabase = createServiceClient();
  const index = await loadReviewIndex(supabase, null);
  if (!index.ok) {
    return (
      <div className="adm-page cat">
        <PageHeader title={t("title")} description={t("intro")} />
        <CatalogTabs active="duplicates" canCards={canCards} />
        <p role="alert" className="cat-hint adm-word--bad">
          {index.missingTable ? tr("missingTable") : tr("loadFailed")}
        </p>
      </div>
    );
  }

  const byId = new Map(index.items.map((i) => [i.id, i]));
  const waived = (id: string) => byId.get(id)?.review?.waivedTasks.includes("duplicate") ?? false;
  const all = index.clusters.map((g) => ({
    ...g,
    strong: TASK_CONFIDENCES.includes(g.confidence),
    kept: g.books.every((b) => waived(b.id)),
    queues: new Set(g.books.map((b) => reviewQueueOf(index.records.get(b.id)?.language))),
  }));
  const open = all.filter((g) => g.strong && !g.kept);
  const kept = all.filter((g) => g.strong && g.kept);

  const words = q.toLowerCase();
  const groups = all
    .filter((g) => g.queues.has(language))
    .filter((g) => (strength ? g.confidence === strength : showAll || g.strong))
    .filter((g) => showResolved || !g.kept)
    .filter(
      (g) =>
        !words ||
        g.books.some((b) => {
          const rec = index.records.get(b.id);
          return [rec?.title, rec?.author, rec?.isbn].some((v) => v?.toLowerCase().includes(words));
        }),
    );

  const totalPages = Math.max(1, Math.ceil(groups.length / PAGE_SIZE));
  const page = Math.min(asked, totalPages);
  const from = (page - 1) * PAGE_SIZE;
  const shown = groups.slice(from, from + PAGE_SIZE);

  // What the comparison needs and the index does not carry, for this page only.
  const ids = shown.flatMap((g) => g.books.map((b) => b.id));
  const { data } = ids.length
    ? await supabase
        .from("catalog_books")
        .select("id, slug, cover_url, category, publisher, koha_biblio_id, catalog_copies(status, shelf_location)")
        .in("id", ids)
    : { data: [] };
  const extras = new Map(((data ?? []) as unknown as Extra[]).map((e) => [e.id, e]));

  const record = (id: string, fallbackTitle: string): DuplicateRecord => {
    const rec = index.records.get(id);
    const extra = extras.get(id);
    const queue = reviewQueueOf(rec?.language);
    return {
      id,
      href: reviewRecordHref(id, { ...DEFAULT_REVIEW_QUERY, language: queue }),
      title: rec?.title ?? fallbackTitle,
      author: rec?.author ?? null,
      cover: extra?.cover_url ?? null,
      seed: extra?.slug ?? id,
      category: extra?.category ?? null,
      listed: byId.get(id)?.isActive ?? true,
      facts: {
        callNumber: rec?.callNumber ?? null,
        isbn: rec?.isbn ?? null,
        year: rec?.year ? String(rec.year) : null,
        publisher: extra?.publisher ?? null,
        copies: extra ? nf.format(summariseCopies(extra.catalog_copies).total) : null,
        language: queue ? tr(`queue.${queue}`) : tr("queue.none"),
        koha: extra?.koha_biblio_id != null ? String(extra.koha_biblio_id) : null,
      },
      version: byId.get(id)?.review?.version ?? 0,
      waived: waived(id),
    };
  };

  const params = {
    language,
    ...(q ? { q } : {}),
    ...(strength ? { strength } : {}),
    ...(one("signals") === "all" ? { signals: "all" } : {}),
    ...(showResolved ? { resolved: "1" } : {}),
  };
  const inQueue = (list: typeof all, queue: "km" | "en") => list.filter((g) => g.queues.has(queue)).length;
  const strong = (confidence: string) => nf.format(open.filter((g) => g.confidence === confidence).length);

  return (
    <div className="adm-page cat">
      <PageHeader
        title={t("title")}
        description={t("intro")}
        actions={
          <Link href={reviewListHref({ ...DEFAULT_REVIEW_QUERY, language })} className="adm-btn bg-brand">
            <ClipboardCheck aria-hidden="true" />
            {t("toReview")}
          </Link>
        }
      />
      <CatalogStats
        label={t("stats.label")}
        unknown={tu("unknown")}
        items={[
          { label: t("stats.open"), value: nf.format(open.length), note: t("stats.openNote") },
          { label: t("stats.high"), value: strong("high"), note: t("stats.highNote") },
          { label: t("stats.medium"), value: strong("medium"), note: t("stats.mediumNote") },
          { label: t("stats.kept"), value: nf.format(kept.length), note: t("stats.keptNote") },
        ]}
      />
      <CatalogTabs active="duplicates" canCards={canCards} />
      <QueueTabs
        label={tr("queuesAria")}
        active={language}
        tabs={REVIEW_QUEUES.map((queue) => {
          const left = inQueue(open, queue);
          const apart = inQueue(kept, queue);
          return {
            key: queue,
            href: `/admin/catalogs/review/duplicates?${new URLSearchParams({ ...params, language: queue })}`,
            label: tr(`queue.${queue}`),
            todo: t("toCheck", { count: left, n: nf.format(left) }),
            done: t("nKept", { n: nf.format(apart) }),
            share: left + apart ? apart / (left + apart) : 0,
          };
        })}
      />
      <p className="cat-hint">{t("note")}</p>
      <DuplicateFilters
        strength={strength}
        showAll={showAll}
        showResolved={showResolved}
        filtered={!!q || !!strength || showAll || showResolved}
        count={t("count", { count: groups.length, n: nf.format(groups.length) })}
      />

      {shown.length === 0 ? (
        <EmptyState title={t("emptyTitle")} description={t("emptyBody")} />
      ) : (
        <ul className="cat-groups">
          {shown.map((g) => (
            <DuplicateGroupCard
              key={g.key}
              confidence={g.confidence}
              signals={g.signals}
              records={g.books.map((b) => record(b.id, b.title))}
              canReview={canReview}
            />
          ))}
        </ul>
      )}

      <div className="cat-pages">
        <Pagination
          variant="bar"
          currentPage={page}
          totalPages={totalPages}
          totalItems={groups.length}
          pageSize={PAGE_SIZE}
          searchParams={{ ...params, page: String(page) }}
          basePath="/admin/catalogs/review/duplicates"
          formatNumber={(n) => nf.format(n)}
          summary={tu("range", { from: nf.format(from + 1), to: nf.format(from + shown.length), total: nf.format(groups.length) })}
        />
      </div>
    </div>
  );
}
