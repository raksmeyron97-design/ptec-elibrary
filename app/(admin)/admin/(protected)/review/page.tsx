import { getLocale, getTranslations } from "next-intl/server";
import { getReviewQueues, getReviewerOptions, type ReviewItem } from "@/app/actions/review";
import { ADMIN_ROLES } from "@/lib/types/roles";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import type { CanonicalStatus } from "@/lib/content-status";
import {
  defaultQueueTab,
  isActionable,
  isPendingView,
  parseQueueTab,
  queueCounts,
  selectPendingView,
  REVIEW_QUEUE_TABS,
  type QueueTab,
} from "@/lib/review/queues";
import ReviewQueueClient from "./_components/ReviewQueueClient";
import { REVIEW_PAGE_SIZES } from "./_components/page-sizes";
import { queueHref } from "./_components/queue-url";
import { requireRouteAccess } from "@/lib/admin/route-guard";

export const dynamic = "force-dynamic";

const DEFAULT_PAGE_SIZE = REVIEW_PAGE_SIZES[0];

type SP = { tab?: string; status?: string; page?: string; size?: string };

/**
 * The verification workspace.
 *
 * Queue state lives in the URL (tab / status / page / size) rather than in the
 * client, so a reviewer working a long backlog can bookmark, share and — the
 * one that actually bites — come back after editing a record without losing
 * their place. Slicing happens here; the client component receives one page
 * and is remounted per view (see the `key` below) so its optimistic removals
 * never outlive the list they were made against.
 *
 * Four of the five tabs are VIEWS over the two queues this page already
 * fetches (lib/review/queues.ts) — "My queue" is a question asked of the same
 * rows, never a second fetch, so a reviewer's personal backlog and the shared
 * one cannot disagree about a record.
 */
export default async function ReviewQueuePage({ searchParams }: { searchParams: Promise<SP> }) {
  /* READ, not write. The queue is where a reviewer *looks* at what is waiting:
     the backlog, each submission's metadata, its validation state and its
     publish blockers. Every mutation on it — approve, reject, assign, verify —
     is a separate `books: write` check inside the action, so a `books: read`
     account gets the whole picture and none of the buttons. Gating the page on
     write, as it was, hid the work from the people who triage it. */
  const { userId, role, can } = await requireRouteAccess("books.review");

  const sp = await searchParams;
  const [t, locale, queues, reviewers] = await Promise.all([
    getTranslations("adminReview"),
    getLocale(),
    getReviewQueues(),
    /* Only fetched when it can be used: the assign dropdown is a write action,
       and listing colleagues to a read-only viewer is a needless disclosure.
       Either collection's write permission qualifies, matching the action's own
       gate — the queue mixes books and theses. */
    can("books.review.assign") || can("research.review.assign")
      ? getReviewerOptions()
      : Promise.resolve([]),
  ]);

  const actionable = queues.pending.filter(isActionable).length;
  const counts = queueCounts(queues.pending, queues.unverifiedLive, userId);

  // No ?tab= yet: open the reviewer's own work when they have some, then
  // whatever is waiting, then the queue nobody knows about.
  const tab: QueueTab = parseQueueTab(sp.tab) ?? defaultQueueTab(counts);

  const source: ReviewItem[] = isPendingView(tab)
    ? selectPendingView(tab, queues.pending, userId)
    : queues.unverifiedLive;

  // Status counts come from the whole tab, never from the page slice — a
  // filter pill reading "(3)" while showing 10 rows is a bug.
  const statusCounts = (() => {
    const present = new Map<CanonicalStatus, number>();
    for (const item of source) present.set(item.status, (present.get(item.status) ?? 0) + 1);
    return [
      { value: "all" as const, count: source.length },
      ...[...present.entries()].map(([value, count]) => ({ value, count })),
    ];
  })();

  const statusFilter =
    isPendingView(tab) && sp.status && statusCounts.some((s) => s.value === sp.status)
      ? sp.status
      : "all";

  const filtered = statusFilter === "all" ? source : source.filter((i) => i.status === statusFilter);

  const requestedSize = Number(sp.size);
  const pageSize = REVIEW_PAGE_SIZES.includes(requestedSize) ? requestedSize : DEFAULT_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(Math.max(1, Number(sp.page ?? "1") || 1), totalPages);
  const size = REVIEW_PAGE_SIZES.includes(requestedSize) ? String(requestedSize) : undefined;
  const nf = numberFormat(locale);
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="adm-page rev">
      <PageHeader
        title={t("title")}
        description={
          <>
            {t("description")}
            {actionable > 0 && <div className="adm-head-count">{t("waiting", { count: nf.format(actionable) })}</div>}
          </>
        }
      />
      <PageTabs
        label={t("tabs.label")}
        active={tab}
        format={(n) => nf.format(n)}
        tabs={REVIEW_QUEUE_TABS.map((key) => ({
          key,
          label: t(`tabs.${key}`),
          count: counts[key],
          href: queueHref({ tab: key, size }),
        }))}
      />
      {tab === "unverifiedLive" && (
        <p className="rev-hint">
          {t("unverifiedLiveHint")}
          {queues.unverifiedLiveCapped && ` ${t("unverifiedLiveCapped")}`}
        </p>
      )}
      <ReviewQueueClient
        key={`${tab}-${statusFilter}-${page}-${pageSize}`}
        items={visible}
        view={{ tab, status: statusFilter, page, totalPages, pageSize, size, total: filtered.length }}
        statusCounts={statusCounts}
        reviewers={reviewers}
        viewer={{
          id: userId,
          role,
          canRestore: ADMIN_ROLES.includes(role),
          /* Per collection, not per page: the queue mixes books and theses, and
             `books: write` says nothing about a thesis. A viewer with one and not
             the other gets action buttons on exactly the half they own. */
          can: {
            book: { write: can("books.review.approve"), assign: can("books.review.assign") },
            research: { write: can("research.review.approve"), assign: can("research.review.assign") },
          },
        }}
      />
    </div>
  );
}
